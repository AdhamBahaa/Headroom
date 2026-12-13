// Update KEY=value lines in .env, keeping everything else as it is.
import fs from 'node:fs';
import path from 'node:path';

export function updateEnvFile(values, file = path.resolve('.env')) {
  const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : [];
  for (const [k, v] of Object.entries(values)) {
    if (v == null) continue;
    const i = lines.findIndex((l) => l.match(new RegExp(`^\\s*${k}\\s*=`)));
    if (i >= 0) lines[i] = `${k}=${v}`;
    else lines.push(`${k}=${v}`);
    process.env[k] = String(v);
  }
  fs.writeFileSync(file, lines.join('\n').replace(/\n*$/, '\n'), { mode: 0o600 });
}
