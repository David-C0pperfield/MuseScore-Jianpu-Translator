import { convertMscxToNMN } from '../src/convert'
import * as fs from 'fs'

const r = convertMscxToNMN(fs.readFileSync(process.env.SCORE!, 'utf-8'))

// 粗略的 NMN 拍数计算器
function measureBeats(text: string): number {
  let beats = 0
  let i = 0
  let tupletDiv = 1 // T 组内除以该系数
  const stack: number[] = []
  while (i < text.length) {
    const c = text[i]
    if (c === 'T' && text[i + 1] === '(') {
      // 找到匹配的括号
      let depth = 0, j = i + 1
      while (j < text.length) {
        if (text[j] === '(') depth++
        if (text[j] === ')') { depth--; if (depth === 0) break }
        j++
      }
      const inner = text.slice(i + 2, j)
      // 组内：每段括号的音符 = 1/2^depth 拍，整组占 normal 比例
      let groupBeats = 0
      let k = 0
      // T(...) 内可能直接是音符（无子括号）
      if (!inner.includes('(')) {
        const noteCount = inner.replace(/[^0-9X]/g, '').length
        beats += noteCount * 0.5 / 1.5
        i = j + 1
        continue
      }
      while (k < inner.length) {
        if (inner[k] === '(') {
          let d2 = 0, maxD = 0, m = k
          while (m < inner.length) {
            if (inner[m] === '(') { d2++; if (d2 > maxD) maxD = d2 }
            if (inner[m] === ')') { d2--; if (d2 === 0) break }
            m++
          }
          const seg = inner.slice(k + 1, m)
          const noteCount = seg.replace(/[^0-9X]/g, '').length
          groupBeats += noteCount * Math.pow(0.5, maxD)
          k = m + 1
        } else k++
      }
      beats += groupBeats / 1.5 // 默认三连音
      tupletDiv = 1
      i = j + 1
      continue
    }
    if (c === '(') {
      let depth = 0, maxD = 0, j = i
      while (j < text.length) {
        if (text[j] === '(') { depth++; if (depth > maxD) maxD = depth }
        if (text[j] === ')') { depth--; if (depth === 0) break }
        j++
      }
      const seg = text.slice(i + 1, j)
      const noteCount = seg.replace(/[^0-9X]/g, '').length
      beats += noteCount * Math.pow(0.5, maxD) / tupletDiv
      i = j + 1
      continue
    }
    if (/[0-9X]/.test(c)) {
      // 音符 + 附点 + 延音线
      i++
      while (text[i] === '.' || text[i] === 'e' || text[i] === 'd') i++
      let v = 1
      let dots = 0
      while (text[i - 1 - dots] === '.') { dots++; }
      v = 1 + (dots ? 1 - Math.pow(0.5, dots) : 0)
      beats += v / tupletDiv
      let p = i
      while (true) {
        while (text[p] === ' ') p++
        if (text[p] !== '-') break
        p++
        let nd = 0
        while (text[p] === '.') {
          p++; nd++
          beats += (nd === 1 ? 0.5 : 0.25) / tupletDiv
        }
        beats += 1 / tupletDiv
      }
      i = p
      continue
    }
    i++
  }
  return beats
}

let bad = 0
for (const line of r.code.split('\n')) {
  if (!line.startsWith('N')) continue
  const measures = line.slice(line.indexOf(':') + 1).trim().split(' | ')
  measures.forEach((m, idx) => {
    const t = m.replace(/\|\|\|$/, '').trim()
    if (t === 'empty') return
    const b = measureBeats(t)
    if (Math.abs(b - 4) > 0.01) {
      bad++
      if (bad <= 10) console.log(`BAD ${line.slice(0, 14)} m${idx + 1}: ${b} beats | ${t.slice(0, 80)}`)
    }
  })
}
console.log(bad === 0 ? 'ALL MEASURES = 4 beats ✓' : `${bad} bad measures`)
