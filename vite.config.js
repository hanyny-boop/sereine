import {defineConfig} from 'vite'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({plugins:[tailwindcss()],server:{watch:{usePolling:true,interval:300}},build:{rollupOptions:{output:{manualChunks:{react:['react','react-dom','react-router-dom'],supabase:['@supabase/supabase-js'],motion:['gsap']}}}}})
