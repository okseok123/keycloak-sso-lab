// 아주 단순한 JSON 파일 저장소 (원자적 쓰기: 임시 파일 → rename)
import fs from 'node:fs';
import path from 'node:path';

export function jsonStore(dir, name, initial) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  let data = initial;
  if (fs.existsSync(file)) data = JSON.parse(fs.readFileSync(file, 'utf8'));
  return {
    file,
    get: () => data,
    save() {
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
      fs.renameSync(tmp, file);
    },
  };
}
