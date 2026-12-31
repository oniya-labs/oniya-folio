import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const KEY = process.env.RUNPOD_KEY;
if (!KEY) {
  console.error("Missing RUNPOD_KEY env var");
  process.exit(1);
}

const API = `https://api.runpod.io/graphql?api_key=${encodeURIComponent(KEY)}`;

async function gql(query, variables = {}) {
  const r = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors));
  return j.data;
}

async function listGpus() {
  const data = await gql(`
    query {
      gpuTypes {
        id
        displayName
        memoryInGb
        communityPrice
        securePrice
        lowestPrice(input: { gpuCount: 1 }) {
          minimumBidPrice
          uninterruptablePrice
          stockStatus
        }
      }
    }
  `);
  const gpus = (data.gpuTypes || [])
    .filter((g) => g.memoryInGb >= 16 && g.memoryInGb <= 48 && g.lowestPrice?.uninterruptablePrice)
    .sort((a, b) => a.lowestPrice.uninterruptablePrice - b.lowestPrice.uninterruptablePrice);
  console.log(JSON.stringify(gpus.slice(0, 12), null, 2));
}

async function startPod(gpuTypeId = "NVIDIA GeForce RTX 4090", cloudType = "SECURE") {
  const pubKeyPath = path.join(os.homedir(), ".ssh", "id_ed25519.pub");
  const pubKey = fs.readFileSync(pubKeyPath, "utf8").trim();

  const data = await gql(
    `
    mutation($input: PodFindAndDeployOnDemandInput!) {
      podFindAndDeployOnDemand(input: $input) {
        id
        name
        desiredStatus
        imageName
        machine { gpuDisplayName }
      }
    }
  `,
    {
      input: {
        cloudType,
        gpuCount: 1,
        volumeInGb: 0,
        containerDiskInGb: 60,
        minVcpuCount: 4,
        minMemoryInGb: 16,
        gpuTypeId,
        name: "oniya-folio-3-lora",
        imageName: "runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04",
        ports: "22/tcp",
        env: [{ key: "PUBLIC_KEY", value: pubKey }],
      },
    }
  );
  console.log(JSON.stringify(data.podFindAndDeployOnDemand, null, 2));
}

async function sshInfo(podId) {
  const data = await gql(
    `
    query($input: PodFilter!) {
      pod(input: $input) {
        id
        desiredStatus
        costPerHr
        runtime {
          uptimeInSeconds
          ports {
            ip
            isIpPublic
            privatePort
            publicPort
            type
          }
        }
      }
    }
  `,
    { input: { podId } }
  );
  console.log(JSON.stringify(data.pod, null, 2));
}

async function listPods() {
  const data = await gql(`
    query {
      myself {
        clientBalance
        pods {
          id
          name
          desiredStatus
          costPerHr
          runtime { uptimeInSeconds gpus { id gpuUtilPercent memoryUtilPercent } }
        }
      }
    }
  `);
  console.log(JSON.stringify(data.myself, null, 2));
}

async function terminatePod(podId) {
  await gql(`mutation($input: PodTerminateInput!) { podTerminate(input: $input) }`, { input: { podId } });
  console.log(`Terminated pod ${podId}`);
}

const [action, arg1, arg2] = process.argv.slice(2);
if (action === "list") await listGpus();
else if (action === "start") await startPod(arg1, arg2);
else if (action === "ssh-info") await sshInfo(arg1);
else if (action === "pods") await listPods();
else if (action === "terminate") await terminatePod(arg1);
else console.log("Usage: node scripts/runpod-train.mjs <list|start|ssh-info|pods|terminate>");
