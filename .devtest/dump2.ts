import { convertMscxToNMN } from '../src/convert'
import * as fs from 'fs'
const r = convertMscxToNMN(fs.readFileSync(process.env.SCORE!, 'utf-8'))
const lines = r.code.split('\n')
const p2 = lines.find(l => l.startsWith('N["Piano 2"]'))!
const measures = p2.slice(p2.indexOf(':') + 1).trim().split(' | ')
for (const idx of [14, 15, 16, 24, 25, 26, 27, 28, 29]) {
  console.log(`m${idx + 1}: ${measures[idx]}`)
}
