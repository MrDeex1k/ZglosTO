import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// Kustomize cannot load files outside a kustomization root, so files shared with
// Compose keep one source of truth and a byte-identical copy verified by check:source.
const repositoryRoot = resolve(import.meta.dirname, '..');
const synchronizedFiles = [
  {
    label: 'White-Label config',
    source: 'config/white-label/zglosto.yaml',
    target: 'k8s/base/config/generated/city.yaml',
  },
  {
    label: 'frontend NGINX config',
    source: 'frontend/production.conf',
    target: 'k8s/base/config/generated/frontend-nginx.conf',
  },
  {
    label: 'storage IAM bootstrap',
    source: 'scripts/provision-storage-iam.sh',
    target: 'k8s/components/rustfs/provision-storage-iam.sh',
  },
] as const;
const checkOnly = process.argv.includes('--check');

for (const file of synchronizedFiles) {
  const source = readFileSync(resolve(repositoryRoot, file.source), 'utf8');
  const targetPath = resolve(repositoryRoot, file.target);

  if (checkOnly) {
    let generated = '';
    try {
      generated = readFileSync(targetPath, 'utf8');
    } catch {
      throw new Error(`Kubernetes copy of the ${file.label} is missing: ${file.target}`);
    }
    if (generated !== source) {
      throw new Error(`${file.target} differs from ${file.source}; run bun run config:k8s:sync`);
    }
    process.stdout.write(`Kubernetes ${file.label} is synchronized.\n`);
  } else {
    mkdirSync(dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, source, 'utf8');
    process.stdout.write(`Synchronized Kubernetes ${file.label}: ${file.target}\n`);
  }
}
