/**
 * MuseScore 乐谱（.mscx XML）→ Sparks NMN 简谱代码 转换器
 *
 * 语法参考：https://github.com/yezhiyi9670/sparks-notation-1
 *  - `P: 1=F 4/4 qpm=120`  调号、拍号、拍速
 *  - `N: 1 1 5 5 | 6 6 5 - | ... |||`  旋律（数字为简谱音级）
 *  - 八度：数字后加 `e`（高八度）/ `d`（低八度），可叠加
 *  - 升降号：数字前加 `#` / `b` / `=`（还原）
 *  - 减时线（符杠分组）：小括号，`(12)` 八分、`((1234))` 十六分
 *  - 延音线：`-`（可带附点 `-.`）；附点：`.`；休止符：`0`
 *  - 三连音：`T(123)`（八分及以下）或 `T 1 2 3`（含四分及以上时值）
 *  - 多声部：同一碎片内多行 `N["名称"]:`
 */

// ---------------------------------------------------------------------------
// 常量表

/** durationType → 以四分音符为 1 的拍数 */
const DURATION_BEATS: Record<string, number> = {
	maxima: 16,
	long: 8,
	breve: 8,
	whole: 4,
	half: 2,
	quarter: 1,
	eighth: 0.5,
	'16th': 0.25,
	'32nd': 0.125,
	'64th': 0.0625,
	'128th': 0.03125,
}

/** concertKey（相对 C 的升降数，五度圈）→ 调名 */
const KEY_NAMES: Record<number, string> = {
	[-7]: 'Cb', [-6]: 'Gb', [-5]: 'Db', [-4]: 'Ab', [-3]: 'Eb', [-2]: 'Bb', [-1]: 'F',
	0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#',
}

/** 音级（0-11）→ 调名（用于超出 -7..7 范围的异常调号） */
const PC_TO_KEY_NAME: Record<number, string> = {
	0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'F#',
	8: 'Eb', 9: 'Ab', 10: 'Bb', 11: 'C',
}

/** 大调音阶各音级相对主音的半音数 */
const SCALE_SEMITONES = [0, 2, 4, 5, 7, 9, 11]

// ---------------------------------------------------------------------------
// 中间结构

interface TupletGroup {
	/** actualNotes / normalNotes，例如八分三连音为 3/2 */
	ratio: number
}

interface RawEvent {
	/** 小节内起始位置（tick） */
	tick: number
	/** 时值（tick） */
	ticks: number
	/** 简谱 token，例如 `b7d`、`1e`、`0`（不含附点） */
	token: string
	/** 最高音的 MIDI 音高（休止符为 -Infinity） */
	pitch: number
	tuplet: TupletGroup | null
	isRest: boolean
	/** 是否存在跨小节向后延伸的延音线 */
	tieOut?: boolean
}

interface NoteEvent {
	/** 简谱 token（不含附点） */
	token: string
	/** 以四分音符为 1 的拍数 */
	beats: number
	/** 是否处于连音符（tuplet）内 */
	tuplet: TupletGroup | null
	/** 是否存在跨小节向后延伸的延音线 */
	tieOut?: boolean
}

// ---------------------------------------------------------------------------
// 音高 → 简谱 token

function accidentalPrefix(subtype: string | undefined): string {
	switch(subtype) {
		case 'accidentalSharp': return '#'
		case 'accidentalFlat': return 'b'
		case 'accidentalNatural': return '='
		case 'accidentalDoubleSharp': return '##'
		case 'accidentalDoubleFlat': return 'bb'
		default: return ''
	}
}

/**
 * 将 MIDI 音高转为简谱 token。
 * 主音（Do）固定落在中央 C 所在八度（C4–B4）内，符合简谱惯例。
 * tonicPc：主音的音级（0=C, 1=C#, ..., 11=B）。
 */
function pitchToToken(pitch: number, tonicPc: number, accSubtype: string | undefined): string {
	// 主音参考点：取 C4..B4 范围内与主音同音级的音
	const refTonic = 60 + (((tonicPc % 12) + 12) % 12)
	const rel = pitch - refTonic
	// 八度带：简谱中一个数字八度带覆盖 [12k, 12k+11]，升降音也在本带内
	const k = Math.floor(rel / 12)
	const base = rel - 12 * k

	const naturalIdx = SCALE_SEMITONES.indexOf(base)
	let degIdx: number
	let prefix = accidentalPrefix(accSubtype)

	if(naturalIdx >= 0) {
		degIdx = naturalIdx
	} else {
		// 变化音：降音 = 将 base+1 对应的音级降低；升音 = 将 base-1 对应的音级升高
		const flatIdx = SCALE_SEMITONES.indexOf(base + 1)
		const sharpIdx = SCALE_SEMITONES.indexOf(base - 1)
		if(prefix === '#' || prefix === '##') {
			degIdx = sharpIdx >= 0 ? sharpIdx : flatIdx
		} else if(prefix === 'b' || prefix === 'bb') {
			degIdx = flatIdx >= 0 ? flatIdx : sharpIdx
		} else if(base === 1 || base === 6) {
			// 无明确记号时的惯例：C#、F# 记作升音
			if(sharpIdx >= 0) { degIdx = sharpIdx; prefix = '#' }
			else { degIdx = flatIdx; prefix = 'b' }
		} else {
			if(flatIdx >= 0) { degIdx = flatIdx; prefix = 'b' }
			else { degIdx = sharpIdx; prefix = '#' }
		}
	}
	if(degIdx < 0) degIdx = 0 // 极端情况（微分音等）兜底

	const number = String(degIdx + 1)
	let octave = ''
	if(k > 0) octave = 'e'.repeat(k)
	else if(k < 0) octave = 'd'.repeat(-k)
	return prefix + number + octave
}

// ---------------------------------------------------------------------------
// token 输出

/** 附点的时值加成：0.5 + 0.25 + ... */
function dotBonus(dots: number): number {
	let sum = 0, unit = 0.5
	for(let i = 0; i < dots; i++) { sum += unit; unit /= 2 }
	return sum
}

/** 拍数值 → 减时线括号层数：层数 d 对应音值 0.5^d（0.5→1 层，0.25→2 层……） */
function beamDepth(beats: number): number {
	let d = 1
	while(d < 5 && Math.pow(0.5, d) > beats + 1e-6) d++
	return d
}

/** 不足一拍的短音符在给定括号层数下需要附加的附点数（如 0.75 拍在 1 层下为 1 个附点） */
function shortNoteDots(beats: number, depth: number): number {
	const base = Math.pow(0.5, depth)
	let dots = 0
	while(dots < 3 && base * (1 + dotBonus(dots + 1)) <= beats + 1e-6) dots++
	return dots
}

/**
 * 生成一拍以上的音符/休止符 token 序列：
 * 先选择合适的附点数（优先让余数落在整拍上），再用 `-`（可带附点）补足余下拍数。
 * 例：1 拍→`1`；2 拍→`1 -`；1.5 拍→`1.`；3 拍→`1. -.`；4 拍→`1 - - -`
 */
function emitLongToken(out: string[], token: string, beats: number, tieOut = false) {
	// 理论最大附点数（dotBonus 收敛于 1，必须设上限避免死循环）
	let maxD = 0
	while(maxD < 4 && 1 + dotBonus(maxD + 1) <= beats + 1e-6) maxD++
	// 优先选择让余数为整拍的附点数（更接近常规记谱）
	let d = maxD
	for(let k = 0; k <= maxD; k++) {
		const r = beats - 1 - dotBonus(k)
		if(r > -1e-6 && Math.abs(r - Math.round(r)) < 1e-6) { d = k; break }
	}
	const headIdx = out.length
	out.push(token + '.'.repeat(d) + (tieOut ? '~' : ''))
	let remain = beats - 1 - dotBonus(d)
	// 延音线：优先整拍 `-`；余下恰好 1.5/1.75 拍时用带附点的延音线；不足 1 拍的余数用同音延音短音符补足
	while(remain > 1e-6) {
		if(Math.abs(remain - 1.75) < 1e-6) { out.push('-..'); remain -= 1.75 }
		else if(Math.abs(remain - 1.5) < 1e-6) { out.push('-.'); remain -= 1.5 }
		else if(remain >= 1 - 1e-6) { out.push('-'); remain -= 1 }
		else {
			const depth = beamDepth(remain)
			const dots = '.'.repeat(shortNoteDots(remain, depth))
			if(token === '0') {
				out.push('('.repeat(depth) + '0' + dots + ')'.repeat(depth))
			} else {
				// 头部加延音线连到尾部的不足一拍短音符
				if(!out[headIdx].endsWith('~')) out[headIdx] += '~'
				out.push('('.repeat(depth) + token + dots + (tieOut ? '~' : '') + ')'.repeat(depth))
			}
			remain = 0
		}
	}
}

/**
 * 将一行（一小节）的 NoteEvent 列表转换为 NMN 小节文本。
 */
function renderMeasure(items: NoteEvent[]): string {
	const out: string[] = []
	let pos = 0 // 当前小节内位置（拍）

	let i = 0
	while(i < items.length) {
		const it = items[i]

		// 连音符：整体包裹 T(...)
		if(it.tuplet) {
			const group = it.tuplet
			const start = i
			while(i < items.length && items[i].tuplet === group) i++
			const members = items.slice(start, i)
			const allShort = members.every(m => m.beats < 1)
			if(allShort) {
				// 按组加括号；括号层数按“记谱音值”（乘回连音比例）计算
				const ratio = group.ratio || 1
				const chunk = members.length <= 6 ? members.length : 3
				const parts: string[] = []
				for(let k = 0; k < members.length; k += chunk) {
					const seg = members.slice(k, k + chunk)
					const written = Math.min(...seg.map(m => m.beats)) * ratio
					parts.push('('.repeat(beamDepth(written)) +
						seg.map(m => m.token).join('') + ')')
				}
				out.push('T' + parts.join(''))
			} else {
				out.push('T')
				for(const m of members) {
					emitLongToken(out, m.token, m.beats)
				}
			}
			pos += members.reduce((s, m) => s + m.beats, 0)
			continue
		}

		// 短音符（不足一拍）：先按“时值相同”切段（混合时值不能共用一组符杠），
		// 再在每段内按拍位对齐分组
		if(it.beats < 1 - 1e-6) {
			// 收集连续短音符段
			const run: NoteEvent[] = []
			let j = i
			while(j < items.length) {
				const nx = items[j]
				if(nx.tuplet || nx.beats >= 1 - 1e-6) break
				run.push(nx)
				j++
			}
			i = j
			// 按相同拍值切段，逐段输出
			let k = 0
			while(k < run.length) {
				const v = run[k].beats
				const groupSize = v >= 0.5 - 1e-6 ? 2 : (v >= 0.25 - 1e-6 ? 4 : 8)
				const members: NoteEvent[] = []
				let sum = 0
				const frac = pos % 1
				const beatRemain = Math.abs(frac) < 1e-6 ? 1 : 1 - frac
				while(k + members.length < run.length) {
					const nx = run[k + members.length]
					if(Math.abs(nx.beats - v) > 1e-6) break
					if(members.length > 0 && sum + v > beatRemain + 1e-6) break
					if(members.length >= groupSize) break
					members.push(nx)
					sum += v
				}
				const depth = beamDepth(v)
				const dots = '.'.repeat(shortNoteDots(v, depth))
				out.push('('.repeat(depth) + members.map(m => m.token + dots + (m.tieOut ? '~' : '')).join('') + ')'.repeat(depth))
				pos += sum
				k += members.length
			}
			continue
		}

		// 一拍及以上的音：token + 附点 + 延音线
		emitLongToken(out, it.token, it.beats, !!it.tieOut)
		pos += it.beats
		i++
	}

	return out.join(' ')
}

// ---------------------------------------------------------------------------
// 主转换流程

export interface ConvertResult {
	/** 生成的 Sparks NMN 代码 */
	code: string
	/** 转换过程中的警告 */
	warnings: string[]
}

function childText(el: Element | null | undefined, tag: string): string | undefined {
	return el?.getElementsByTagName(tag)[0]?.textContent?.trim() || undefined
}

/** MuseScore 4.4+ 的新拍速格式：值为“每秒四分音符数”；旧格式为四分音符/分钟 */
function normalizeQpm(tempoPerSecondOrQpm: number): number {
	return tempoPerSecondOrQpm < 20 ? Math.round(tempoPerSecondOrQpm * 60) : Math.round(tempoPerSecondOrQpm)
}

/**
 * 解析 .mscx XML 并生成 Sparks NMN 代码。
 */
export function convertMscxToNMN(xmlText: string): ConvertResult {
	const warnings: string[] = []
	const doc = new DOMParser().parseFromString(xmlText, 'application/xml')
	if(doc.getElementsByTagName('parsererror').length > 0) {
		throw new Error('XML 解析失败，请确认文件是有效的 MuseScore 乐谱')
	}
	const score = doc.getElementsByTagName('Score')[0]
	if(!score) throw new Error('文件中没有找到 Score 节点，可能不是 MuseScore 乐谱')

	const division = parseInt(childText(score, 'Division') ?? '480', 10) || 480

	// --- 文档信息 ---
	const metaTags: Record<string, string> = {}
	for(const el of Array.from(score.getElementsByTagName('metaTag'))) {
		const name = el.getAttribute('name')
		const text = el.textContent?.trim()
		if(name && text) metaTags[name] = text
	}

	// --- 声部名称：Part → 所属 Staff 列表 ---
	// 一个 Part 含多个 Staff（如钢琴大谱表）时，名称加序号后缀
	const staffNames: Record<string, string> = {}
	for(const part of Array.from(doc.getElementsByTagName('Part'))) {
		const trackName = childText(part, 'trackName') ?? ''
		const staffIds = Array.from(part.children)
			.filter(c => c.tagName === 'Staff')
			.map(c => c.getAttribute('id') ?? '')
			.filter(Boolean)
		if(staffIds.length === 0) continue
		staffIds.forEach((sid, idx) => {
			staffNames[sid] = staffIds.length > 1 && trackName
				? `${trackName} ${idx + 1}`
				: trackName
		})
	}

	// Staff 元素顺序即显示顺序（只取 Score 直接子元素）
	const staffEls = Array.from(score.children).filter(el => el.tagName === 'Staff')
	if(staffEls.length === 0) throw new Error('乐谱中没有找到任何 Staff')

	// --- 全局状态 ---
	const staffLines: string[] = []
	let concertKey: number | null = null
	let sigN = 4, sigD = 4
	let meterSeen = false
	let qpm: number | undefined
	const seenKeys = new Set<number>()

	// --- 逐 Staff 转换 ---
	staffEls.forEach((staffEl, staffIndex) => {
		const staffId = staffEl.getAttribute('id') ?? ''
		const partName = staffNames[staffId] ?? ''

		const measuresText: string[] = []
		let tonicPc = 0
		let keySeen = false
		let meterBeats = 4

		for(const measure of Array.from(staffEl.children).filter(el => el.tagName === 'Measure')) {
			// 收集本小节所有声部的事件
			const voiceEls = Array.from(measure.children).filter(el => el.tagName === 'voice')
			const containers = voiceEls.length > 0 ? voiceEls : [measure]

			const allVoiceEvents: RawEvent[][] = []
			const state = { tonicPc }
			for(const container of containers) {
				allVoiceEvents.push(collectVoiceEvents(container, division, state, {
					onKeySig: (ck) => {
						if(!keySeen) {
							keySeen = true
							concertKey = ck
							tonicPc = (((7 * ck) % 12) + 12) % 12
							state.tonicPc = tonicPc
							seenKeys.add(tonicPc)
						}
					},
					onTimeSig: (n, d) => {
						if(!meterSeen && n > 0 && d > 0) {
							meterSeen = true
							sigN = n; sigD = d
							meterBeats = n * (4 / d)
						}
					},
					onTempo: (t) => {
						if(qpm === undefined) qpm = normalizeQpm(t)
					},
					warnings,
				}))
			}

			// 多声部：选择事件数最多的声部作为输出线（旋律/节奏骨架），
			// 其余声部（往往是持续和音声部）忽略——简谱为单旋律线
			let events = allVoiceEvents[0] ?? []
			if(allVoiceEvents.length > 1) {
				let best = events
				for(const evs of allVoiceEvents) {
					if(evs.length > best.length) best = evs
				}
				events = best
			}

			// 事件 → NoteEvent，空隙与小节尾部用休止符填充
			const meterTicks = Math.round(meterBeats * division)
			const items: NoteEvent[] = []
			let cursor = 0
			for(const ev of events) {
				if(ev.tick > cursor) {
					items.push({ token: '0', beats: (ev.tick - cursor) / division, tuplet: null })
					cursor = ev.tick
				}
				items.push({ token: ev.token, beats: ev.ticks / division, tuplet: ev.tuplet, tieOut: ev.tieOut })
				cursor = ev.tick + ev.ticks
			}
			if(cursor < meterTicks - 1) {
				items.push({ token: '0', beats: (meterTicks - cursor) / division, tuplet: null })
				cursor = meterTicks
			}

			if(items.length === 0) {
				measuresText.push('empty')
			} else {
				// 时值校验
				if(Math.abs(cursor - meterTicks) > division * 0.02 && (keySeen || meterSeen)) {
					const label = partName || `声部${staffIndex + 1}`
					warnings.push(`${label} 第 ${measuresText.length + 1} 小节时值与拍号不符，渲染结果可能不正确`)
				}
				measuresText.push(renderMeasure(items))
			}
		}

		const lineText = measuresText.join(' | ') + ' |||'
		staffLines.push(partName ? `N["${partName}"]: ${lineText}` : `N: ${lineText}`)
	})

	if(seenKeys.size > 1) {
		warnings.push('各声部调号不一致，简谱仅支持单一调号，请以第一声部为准人工检查')
	}

	// --- 组装文档 ---
	const docLines: string[] = []
	if(metaTags['workTitle']) docLines.push(`Dt: ${metaTags['workTitle']}`)
	if(metaTags['subtitle']) docLines.push(`Ds: ${metaTags['subtitle']}`)
	if(metaTags['composer']) docLines.push(`Da[作曲]: ${metaTags['composer']}`)
	if(metaTags['lyricist']) docLines.push(`Da[作词]: ${metaTags['lyricist']}`)
	if(metaTags['arranger']) docLines.push(`Da[编曲]: ${metaTags['arranger']}`)

	const ck = concertKey ?? 0
	const keyName = KEY_NAMES[ck] ?? PC_TO_KEY_NAME[(((7 * ck) % 12 + 12) % 12)] ?? 'C'
	let props = `P: 1=${keyName} ${sigN}/${sigD}`
	if(qpm) props += ` qpm=${qpm}`
	docLines.push(props)
	docLines.push('---')
	docLines.push(...staffLines)

	return { code: docLines.join('\n'), warnings: dedupe(warnings) }
}

function dedupe(list: string[]): string[] {
	return Array.from(new Set(list))
}

// ---------------------------------------------------------------------------
// 单声部事件收集

interface CollectCallbacks {
	onKeySig(ck: number): void
	onTimeSig(n: number, d: number): void
	onTempo(t: number): void
	warnings: string[]
}

interface CollectState {
	tonicPc: number
}

/**
 * 遍历一个声部容器（<voice> 或 <Measure>），产出带 tick 位置的事件列表。
 * 延音线（Tie）连接的相邻同谱音符会合并为一个事件。
 */
function collectVoiceEvents(container: Element, division: number, state: CollectState, cb: CollectCallbacks): RawEvent[] {
	const events: RawEvent[] = []
	const tupletStack: TupletGroup[] = []
	let tick = 0
	let pendingTie: RawEvent | null = null

	const flushTie = (isEndOfMeasure = false) => {
		if(pendingTie) {
			if(isEndOfMeasure) pendingTie.tieOut = true
			events.push(pendingTie)
			pendingTie = null
		}
	}

	const beatsToTicks = (beats: number) => Math.round(beats * division)

	const walk = (el: Element) => {
		for(const child of Array.from(el.children)) {
			switch(child.tagName) {
				case 'KeySig': {
					const ck = parseInt(childText(child, 'concertKey') ?? '0', 10)
					if(!isNaN(ck)) cb.onKeySig(ck)
					break
				}
				case 'TimeSig': {
					const n = parseInt(childText(child, 'sigN') ?? '4', 10)
					const d = parseInt(childText(child, 'sigD') ?? '4', 10)
					if(!isNaN(n) && !isNaN(d)) cb.onTimeSig(n, d)
					break
				}
				case 'Tempo': {
					const t = parseFloat(childText(child, 'tempo') ?? '')
					if(!isNaN(t) && t > 0) cb.onTempo(t)
					break
				}
				case 'Tuplet': {
					const actual = parseInt(childText(child, 'actualNotes') ?? '3', 10) || 3
					const normal = parseInt(childText(child, 'normalNotes') ?? '2', 10) || 2
					tupletStack.push({ ratio: actual / normal })
					break
				}
				case 'endTuplet': {
					tupletStack.pop()
					break
				}
				case 'Chord': {
					const durType = childText(child, 'durationType') ?? 'quarter'
					const dots = parseInt(childText(child, 'dots') ?? '0', 10) || 0
					const factor = DURATION_BEATS[durType]
					if(factor === undefined) {
						cb.warnings.push(`已跳过未知的时值类型「${durType}」`)
						break
					}
					let beats = factor * (1 + dotBonus(dots))
					const tg = tupletStack[tupletStack.length - 1] ?? null
					if(tg) beats /= tg.ratio
					const ticks = beatsToTicks(beats)

					const notes = Array.from(child.getElementsByTagName('Note'))
					if(notes.length === 0) break
					// 取最高音作为简谱音高
					let topPitch = -Infinity
					let topNote: Element = notes[0]
					for(const n of notes) {
						const p = parseInt(childText(n, 'pitch') ?? '-1', 10)
						if(p > topPitch) { topPitch = p; topNote = n }
					}
					const accEl = topNote.getElementsByTagName('Accidental')[0]
					const accSubtype = accEl?.getElementsByTagName('subtype')[0]?.textContent?.trim()

					const ev: RawEvent = {
						tick, ticks,
						token: pitchToToken(topPitch, state.tonicPc, accSubtype),
						pitch: topPitch,
						tuplet: tg,
						isRest: false,
					}

					// 延音线：有 <next> 为连向下个音，有 <prev> 为承接上个音（按最高音判定）
					const tieSpanners = Array.from(topNote.getElementsByTagName('Spanner'))
						.filter(sp => sp.getAttribute('type') === 'Tie')
					const hasForward = tieSpanners.some(sp => sp.getElementsByTagName('next').length > 0)
					const hasBackward = tieSpanners.some(sp => sp.getElementsByTagName('prev').length > 0)
					if(hasForward && hasBackward) {
						if(pendingTie && pendingTie.pitch === ev.pitch) pendingTie.ticks += ticks
						else { flushTie(false); pendingTie = ev }
					} else if(hasForward) {
						flushTie(false)
						pendingTie = ev
					} else if(hasBackward) {
						// 延音链终点：合并后立刻落地，避免后续音符被错误并入或误判为跨小节延音
						if(pendingTie && pendingTie.pitch === ev.pitch) {
							pendingTie.ticks += ticks
							flushTie(false)
						} else {
							flushTie(false)
							events.push(ev)
						}
					} else {
						flushTie(false)
						events.push(ev)
					}
					tick += ticks
					break
				}
				case 'Rest': {
					flushTie()
					const durType = childText(child, 'durationType') ?? 'quarter'
					const dots = parseInt(childText(child, 'dots') ?? '0', 10) || 0
					const factor = DURATION_BEATS[durType]
					if(factor === undefined) break
					let beats = factor * (1 + dotBonus(dots))
					const tg = tupletStack[tupletStack.length - 1] ?? null
					if(tg) beats /= tg.ratio
					events.push({
						tick, ticks: beatsToTicks(beats),
						token: '0', pitch: -Infinity, tuplet: tg, isRest: true,
					})
					tick += beatsToTicks(beats)
					break
				}
				// Backup / Fraction / Beam / StemDirection / Spanner 等忽略
				default:
					break
			}
		}
	}
	walk(container)
	flushTie(true)
	return events
}