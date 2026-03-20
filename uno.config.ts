import { defineConfig, presetUno, presetIcons } from 'unocss';
import presetTypography from '@unocss/preset-typography';
import transformerDirectives from '@unocss/transformer-directives';

export default defineConfig({
	presets: [
		presetUno(),
		presetIcons({ scale: 1.2, cdn: 'https://esm.sh/' }),
		presetTypography()
	],
	transformers: [transformerDirectives()],
	shortcuts: {
		'btn': 'px-4 py-2 rounded-lg font-medium transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
		'btn-primary': 'btn bg-indigo-600 text-white hover:bg-indigo-700 active:bg-indigo-800',
		'btn-ghost': 'btn bg-transparent text-gray-400 hover:bg-gray-700',
		'btn-danger': 'btn bg-red-600 text-white hover:bg-red-700',
		'input-field': 'w-full px-4 py-3 rounded-lg border border-gray-600 bg-gray-800 text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200',
		'card': 'bg-gray-800 rounded-xl shadow-sm border border-gray-700 p-6',
	},
	safelist: [
		'i-ph-dots-three-vertical',
		'i-ph-plus-circle',
		'i-ph-trash',
		'i-ph-archive',
		'i-ph-brain',
		'i-ph-chat-circle-text',
		'i-ph-calendar-dots',
		'i-ph-terminal',
		'i-ph-paper-plane-right-fill',
		'i-ph-stop-fill',
		'i-ph-stop-circle',
		'i-ph-arrow-clockwise',
		'i-ph-power',
		'i-ph-play',
		'i-ph-star',
		'i-ph-spinner',
		'i-ph-calendar-blank',
	]
});
