// 直接测试 pitchToToken 与单个声部收集
import { convertMscxToNMN } from '../src/convert'
import * as fs from 'fs'
const r = convertMscxToNMN(fs.readFileSync(process.env.SCORE!, 'utf-8'))
const p2 = r.code.split('\n').find(l => l.startsWith('N["Piano 2"]'))!
const measures = p2.slice(p2.indexOf(':') + 1).trim().split(' | ')
console.log('m16 raw:', JSON.stringify(measures[15]))
console.log('m16b raw:', JSON.stringify(measures[14]))
