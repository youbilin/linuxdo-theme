import { defineConfig } from 'vite';
import { createThemeViteConfig } from '../../build/theme-vite';

export default defineConfig(createThemeViteConfig(__dirname));
