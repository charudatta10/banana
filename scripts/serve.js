import {assets} from '../web/release.js'

const paths = new Set([...assets, 'sw.js', 'release.banana'])
export const server = Bun.serve({hostname: '127.0.0.1', port: Number(process.env.PORT || 8080),
  fetch(request) {
    const name = new URL(request.url).pathname.slice(1) || 'index.html'
    return paths.has(name) ? new Response(Bun.file(`dist/${name}`)) : new Response('Not found', {status: 404})
  }
})
console.log(`Banana: ${server.url}`)
