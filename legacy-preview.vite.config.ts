import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import {legacyPreviewPlugin} from './scripts/legacy-preview-plugin';
export default defineConfig({root:import.meta.dirname+'/firebase-app',publicDir:import.meta.dirname+'/public',server:{host:'127.0.0.1',port:5173,strictPort:true,fs:{allow:[import.meta.dirname]}},css:{postcss:{plugins:[tailwindcss()]}},plugins:[legacyPreviewPlugin(),react()],resolve:{alias:{'@':import.meta.dirname}},build:{outDir:'/tmp/legacy-preview-build',emptyOutDir:true,rollupOptions:{input:{politicalPreview:import.meta.dirname+'/firebase-app/political-preview.html',publicRegistrationPreview:import.meta.dirname+'/firebase-app/public-registration-preview.html'}}}});
