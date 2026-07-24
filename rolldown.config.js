import { defineConfig } from 'rolldown';
import { dts } from 'rolldown-plugin-dts';

export default defineConfig([
	{
		input: 'src/index.ts',
		output: { file: 'dist/index.mjs', format: 'esm' }
	},
	{
		input: 'src/index.ts',
		output: { file: 'dist/index.cjs', format: 'cjs' }
	},
	{
		input: 'src/index.ts',
		output: { dir: 'dist', format: 'esm' },
		plugins: [dts({ emitDtsOnly: true })]
	}
]);
