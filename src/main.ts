import './style.css'
import { SparksNMN, NMNI18n } from '@sparks-notation/core'
import { Equifield } from '@sparks-notation/core/equifield/equifield'
import { FontLoaderProxy } from '@sparks-notation/core/renderer/FontLoaderProxy'
import { readMscx } from './mscz'
import { convertMscxToNMN } from './convert'

const fileInput = document.getElementById('file-input') as HTMLInputElement
const loadSampleBtn = document.getElementById('load-sample') as HTMLButtonElement
const renderBtn = document.getElementById('render-btn') as HTMLButtonElement
const downloadBtn = document.getElementById('download-btn') as HTMLButtonElement
const printBtn = document.getElementById('print-btn') as HTMLButtonElement
const statusEl = document.getElementById('status') as HTMLDivElement
const codeEl = document.getElementById('code') as HTMLTextAreaElement
const previewEl = document.getElementById('preview') as HTMLDivElement
const progressEl = document.getElementById('render-progress') as HTMLDivElement
const errorsEl = document.getElementById('errors') as HTMLDivElement

let equifield: Equifield | null = null
let fontsReady = false

function setStatus(text: string, isError = false) {
	statusEl.textContent = text
	statusEl.classList.toggle('error', isError)
}

function showErrors(text: string) {
	errorsEl.textContent = text
	errorsEl.classList.toggle('hidden', !text)
}

// --- 字体加载（渲染必需） ---
function ensureFonts(): Promise<void> {
	return new Promise(resolve => {
		if(fontsReady) { resolve(); return }
		progressEl.classList.remove('hidden')
		FontLoaderProxy.requestFontLoad('core-resources/font', () => {
			fontsReady = true
			progressEl.classList.add('hidden')
			resolve()
		}, (done: number, total: number) => {
			progressEl.textContent = `正在加载简谱字体 ${done}/${total} ……`
		})
	})
}

// --- 渲染 ---
function renderNMN() {
	const code = codeEl.value.trim()
	if(!code) return
	showErrors('')
	try {
		const result = SparksNMN.parse(code)
		const fields = SparksNMN
			.render(result.result, NMNI18n.languages.zh_cn)
			.filter(f => f.label !== 'topPrintMargin')

		previewEl.innerHTML = ''
		if(equifield) { equifield.destroy(); equifield = null }
		equifield = new Equifield(previewEl as HTMLDivElement)
		equifield.resize()
		equifield.render(fields)
		printBtn.disabled = false
		setStatus('渲染完成。')
	} catch(err: any) {
		console.error(err)
		showErrors('渲染失败：' + (err?.message ?? String(err)))
		setStatus('渲染失败', true)
	}
}

async function renderWithFonts() {
	renderBtn.disabled = true
	try {
		await ensureFonts()
		renderNMN()
	} finally {
		renderBtn.disabled = false
	}
}

// --- 文件转换 ---
async function handleFile(file: File) {
	try {
		setStatus(`正在读取 ${file.name} ……`)
		const xml = await readMscx(file)
		const { code, warnings } = convertMscxToNMN(xml)
		codeEl.value = code
		downloadBtn.disabled = false
		renderBtn.disabled = false
		if(warnings.length > 0) {
			setStatus('转换完成，但有 warnings：\n· ' + warnings.join('\n· '), true)
		} else {
			setStatus(`转换完成：${file.name}`)
		}
		await renderWithFonts()
	} catch(err: any) {
		console.error(err)
		setStatus('转换失败：' + (err?.message ?? String(err)), true)
	}
}

fileInput.addEventListener('change', () => {
	const file = fileInput.files?.[0]
	if(file) handleFile(file)
	fileInput.value = ''
})

async function loadSample(path: string, name: string) {
	try {
		setStatus('正在加载示例……')
		const res = await fetch(path)
		if(!res.ok) throw new Error('示例文件加载失败')
		const blob = new Blob([await res.text()], { type: 'application/xml' })
		await handleFile(new File([blob], name))
	} catch(err: any) {
		setStatus('加载示例失败：' + (err?.message ?? String(err)), true)
	}
}

loadSampleBtn.addEventListener('click', () => {
	void loadSample('examples/测试谱.mscx', '测试谱.mscx')
})
const loadSample2Btn = document.getElementById('load-sample-2') as HTMLButtonElement
loadSample2Btn.addEventListener('click', () => {
	void loadSample('examples/Czerny-Der-feste-Anschlag.mscx', 'Czerny-Der-feste-Anschlag.mscx')
})

renderBtn.addEventListener('click', () => { void renderWithFonts() })

downloadBtn.addEventListener('click', () => {
	const blob = new Blob([codeEl.value], { type: 'text/plain;charset=utf-8' })
	const a = document.createElement('a')
	a.href = URL.createObjectURL(blob)
	a.download = 'score.nmn.txt'
	a.click()
	URL.revokeObjectURL(a.href)
})

printBtn.addEventListener('click', () => {
	if(!equifield) return
	const titleMatch = codeEl.value.match(/^Dt:\s*(.+)$/m)
	const prevTitle = document.title
	if(titleMatch?.[1]) document.title = titleMatch[1].trim()
	window.print()
	document.title = prevTitle
})

window.addEventListener('beforeprint', () => { equifield?.resize() })
window.addEventListener('afterprint', () => { equifield?.resize() })

// 支持直接把文件拖到页面上
document.addEventListener('dragover', e => { e.preventDefault() })
document.addEventListener('drop', e => {
	e.preventDefault()
	const file = e.dataTransfer?.files?.[0]
	if(file) void handleFile(file)
})

// 预热字体加载
void ensureFonts()