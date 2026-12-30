#!/usr/bin/env python3
"""
Kaggle GPU Multi-LoRA training script for Mink 1.5B (Oniya Folio).

Trains 3 specialized LoRA adapters on a single loaded Qwen/Qwen2.5-1.5B-Instruct base:
  1. resume-writer-lora.tar.gz
  2. resume-weave-lora.tar.gz
  3. resume-parser-lora.tar.gz
"""

import gc
import glob
import os
import subprocess
import sys
import tarfile

def ensure_deps():
    try:
        import peft  # noqa: F401
        import datasets  # noqa: F401
        import accelerate  # noqa: F401
    except ImportError:
        subprocess.check_call(
            [
                sys.executable,
                "-m",
                "pip",
                "install",
                "-q",
                "peft==0.13.2",
                "datasets==3.1.0",
                "accelerate==1.1.1",
                "transformers==4.46.3",
            ]
        )

ensure_deps()

import torch
from datasets import load_dataset
from peft import LoraConfig, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer, Trainer, TrainingArguments

BASE_MODEL = "Qwen/Qwen2.5-0.5B-Instruct"
ADAPTERS = [
    ("resume-summary-lora", "resume-summary-lora.jsonl", 3, 448, 16, 32),
    ("resume-headline-lora", "resume-headline-lora.jsonl", 3, 384, 16, 32),
    ("resume-score-lora", "resume-score-lora.jsonl", 3, 512, 16, 32),
    ("resume-bullets-lora", "resume-bullets-lora.jsonl", 3, 384, 16, 32),
    ("resume-weave-lora", "resume-weave-lora.jsonl", 3, 384, 8, 16),
    ("resume-skills-lora", "resume-skills-lora.jsonl", 3, 256, 8, 16),
    ("resume-prose-lora", "resume-prose-lora.jsonl", 5, 384, 8, 16),
    ("resume-parser-lora", "resume-parser-lora.jsonl", 6, 512, 8, 16),
    ("resume-tone-lora", "resume-tone-lora.jsonl", 5, 384, 8, 16),
    ("resume-verify-lora", "resume-verify-lora.jsonl", 5, 384, 8, 16),
]

def find_data_file(filename):
    candidates = glob.glob(f"/kaggle/input/**/{filename}", recursive=True)
    if candidates:
        return candidates[0]
    local = os.path.join("data", filename)
    if os.path.exists(local):
        return local
    raise FileNotFoundError(f"Could not find dataset file {filename} in /kaggle/input or ./data")

def detect_device():
    if torch.cuda.is_available():
        return "cuda", torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    return "cpu", torch.float32

def train_one(base_model, tokenizer, device, dtype, name, data_file, epochs, max_len, r=8, alpha=16):
    data_path = find_data_file(data_file)
    print(f"\n=== Training {name} from {data_path} (epochs={epochs}, max_len={max_len}, r={r}, alpha={alpha}) ===")

    lora_cfg = LoraConfig(
        r=r,
        lora_alpha=alpha,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
    )
    model = get_peft_model(base_model, lora_cfg)
    model.print_trainable_parameters()

    ds = load_dataset("json", data_files=data_path, split="train")

    def tokenize_row(row):
        msgs = row["messages"]
        prompt_text = tokenizer.apply_chat_template(msgs[:-1], tokenize=False, add_generation_prompt=True)
        full_text = tokenizer.apply_chat_template(msgs, tokenize=False)
        prompt_ids = tokenizer(prompt_text, truncation=True, max_length=max_len)["input_ids"]
        full_enc = tokenizer(full_text, truncation=True, max_length=max_len, padding="max_length")
        input_ids = full_enc["input_ids"]
        labels = [-100] * len(input_ids)
        start = min(len(prompt_ids), len(input_ids))
        for i in range(start, len(input_ids)):
            if input_ids[i] != tokenizer.pad_token_id:
                labels[i] = input_ids[i]
        full_enc["labels"] = labels
        return full_enc

    tok_ds = ds.map(tokenize_row, remove_columns=ds.column_names)

    out_dir = os.path.join("/kaggle/working", name) if os.path.exists("/kaggle/working") else os.path.join("dist-lora", name)
    ckpt_dir = out_dir + "-ckpt"

    batch_size = 8 if dtype == torch.bfloat16 else 4
    train_args = TrainingArguments(
        output_dir=ckpt_dir,
        num_train_epochs=epochs,
        per_device_train_batch_size=batch_size,
        gradient_accumulation_steps=2,
        gradient_checkpointing=True,
        learning_rate=2e-4,
        warmup_ratio=0.05,
        lr_scheduler_type="cosine",
        fp16=(dtype == torch.float16),
        bf16=(dtype == torch.bfloat16),
        logging_steps=20,
        save_strategy="no",
        report_to="none",
        dataloader_pin_memory=False,
    )

    trainer = Trainer(model=model, args=train_args, train_dataset=tok_ds)
    trainer.train()

    os.makedirs(out_dir, exist_ok=True)
    model.save_pretrained(out_dir)
    tokenizer.save_pretrained(out_dir)

    tar_path = out_dir + ".tar.gz"
    with tarfile.open(tar_path, "w:gz") as tar:
        tar.add(out_dir, arcname=os.path.basename(out_dir))
    print(f"[Saved] {tar_path} ({os.path.getsize(tar_path)} bytes)")

    # Cleanly unwrap PEFT adapter from base_model for the next LoRA
    unwrapped = model.unload()
    del model, trainer, tok_ds, ds
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    return unwrapped

def main():
    device, dtype = detect_device()
    print(f"[Oniya Folio 3-LoRA Trainer] device={device} dtype={dtype} base={BASE_MODEL}")
    if device != "cuda":
        raise RuntimeError("CUDA GPU is required. In Colab: Runtime -> Change runtime type -> T4 GPU.")

    tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    base_model = AutoModelForCausalLM.from_pretrained(
        BASE_MODEL,
        torch_dtype=dtype,
        low_cpu_mem_usage=True,
    ).to(device)
    base_model.enable_input_require_grads()

    only = sys.argv[1] if len(sys.argv) > 1 else None
    for name, data_file, epochs, max_len, r, alpha in ADAPTERS:
        if only and only not in name:
            continue
        base_model = train_one(base_model, tokenizer, device, dtype, name, data_file, epochs, max_len, r, alpha)

    print("\nAll 3 LoRA archives built successfully!")

if __name__ == "__main__":
    main()
