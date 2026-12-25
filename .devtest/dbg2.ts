import { convertMscxToNMN } from '../src/convert'
import * as fs from 'fs'
const r = convertMscxToNMN(fs.readFileSync(process.env.SCORE!, 'utf-8'))
const p1 = r.code.split('\n').find(l => l.startsWith('N["Piano 1"]'))!
const measures = p1.slice(p1.indexOf(':') + 1).trim().split(' | ')
console.log('m25:', JSON.stringify(measures[24]))
console.log('m24:', JSON.stringify(measures[23]))
console.log('m26:', JSON.stringify(measures[25]))
console.log('m39:', JSON.stringify(measures[38]))
const p2 = r.code.split('\n').find(l => l.startsWith('N["Piano 2"]'))!
const m2 = p2.slice(p2.indexOf(':') + 1).trim().split(' | ')
console.log('P2 m17:', JSON.stringify(m2[16]))
console.log('P2 m39:', JSON.stringify(m2[38]))
