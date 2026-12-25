import { defineConfig } from 'vite'

// vendor/ 下的 sparks-notation 源码通过 file: 依赖接入，
// 它们是未编译的 TypeScript 源码，需要排除出预构建，直接交给 Vite 编译。
export default defineConfig({
	optimizeDeps: {
		exclude: ['@sparks-notation/core', '@sparks-notation/util'],
	},
	build: {
		chunkSizeWarningLimit: 4000,
	},
})