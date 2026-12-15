import {lstat,symlink,readFile,writeFile} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),args=process.argv.slice(2)
const i=args.indexOf('--media'),source=resolve(i>=0?args[i+1]:'../Sereine-Media'),target=resolve(root,'public/media')
await lstat(resolve(source,'images'))
try{await lstat(target);console.log('public/media already exists. Remove that preview link before changing media folders.');process.exit(1)}catch(e){if(e.code!=='ENOENT')throw e}
await symlink(source,target,process.platform==='win32'?'junction':'dir')
console.log('Preview media linked. Set VITE_CATALOG_MODE=preview and VITE_MEDIA_BASE_URL=/media in .env.local, then npm run dev. Remove the public/media link before a production build.')
