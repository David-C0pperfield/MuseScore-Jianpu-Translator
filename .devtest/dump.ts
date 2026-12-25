import { convertMscxToNMN } from '../src/convert'
import * as fs from 'fs'
const r = convertMscxToNMN(fs.readFileSync(process.env.SCORE!, 'utf-8'))
const lines = r.code.split('\n')
for (const l of lines) {
  if (!l.startsWith('N')) { console.log(l); continue }
  const name = l.slice(0, l.indexOf(']') + 1) || 'N'
  const measures = l.slice(l.indexOf(':') + 1).trim().split(' | ')
  console.log(`${name} 共 ${measures.length} 小节`)
  // 打印第 1、54、55、64-68、39 小节
  for (const idx of [0, 38, 53, 54, 63, 64, 65, 66, 67]) {
    if (measures[idx] !== undefined) console.log(`  m${idx + 1}: ${measures[idx]}`)
  }
}
console.log('WARNINGS:', r.warnings.join('; ') || '(none)')
