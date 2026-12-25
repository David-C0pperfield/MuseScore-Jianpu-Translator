import { SparksNMN } from '@sparks-notation/core'
import { convertMscxToNMN } from '../src/convert'
import * as fs from 'fs'

const xml = fs.readFileSync(process.env.SCORE, 'utf-8')
const r = convertMscxToNMN(xml)
console.log('=== WARNINGS ===')
console.log(r.warnings.join('\n') || '(none)')
console.log('=== PARSE ===')
const res: any = SparksNMN.parse(r.code)
const issues = res.issues || []
let errors = 0
for (const issue of issues) {
  const s = JSON.stringify(issue)
  if (/"severity":(2|3)/.test(s) || /error/i.test(s)) {
    console.log(s.slice(0, 260))
    errors++
    if (errors > 12) break
  }
}
console.log(errors === 0 ? `no errors (total issues: ${issues.length})` : `ERRORS: ${errors}+`)
