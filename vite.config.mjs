import {defineConfig} from 'vite';
// Only the real entry belongs to this game. QA fixtures and prior source
// checkpoints include standalone pages and their own dependency trees.
export default defineConfig({
  server:{host:'127.0.0.1',port:5197,strictPort:true,hmr:false,
    watch:{ignored:['**/archive/**','**/evaluation/**','**/docs/**','**/artifacts/**','**/source/**','**/tests/**','**/dist/**']}},
  optimizeDeps:{entries:['index.html'],include:['three','three/webgpu','three/addons/loaders/HDRLoader.js','three/examples/jsm/loaders/GLTFLoader.js','@dimforge/rapier3d-compat']}
});
