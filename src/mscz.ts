import JSZip from 'jszip'

/**
 * 从用户选择的文件中读取 MuseScore 乐谱的 .mscx XML 文本。
 * 支持 .mscz（zip 包）、.mscx（未压缩 XML）与 .zip。
 */
export async function readMscx(file: File): Promise<string> {
	const name = file.name.toLowerCase()
	if(name.endsWith('.mscz') || name.endsWith('.zip')) {
		const zip = await JSZip.loadAsync(await file.arrayBuffer())
		// .mscz 内部有一个与文件同名的 .mscx
		const candidates: string[] = []
		zip.forEach((path) => { candidates.push(path) })
		const mscxPath =
			candidates.find(p => p.toLowerCase().endsWith('.mscx')) ??
			candidates.find(p => !p.endsWith('/') && !p.startsWith('Thumbnails'))
		if(!mscxPath) {
			throw new Error('压缩包中找不到 .mscx 乐谱文件')
		}
		return await zip.file(mscxPath)!.async('string')
	}
	return await file.text()
}