import * as v from '../v4.js'
import createFFmpeg from "./@ffmpeg/core/dist/esm/ffmpeg-core.js"
import *as rework from '../reworkcss.js'
const ffmpeg = await createFFmpeg({ log: true })
const h = window[Symbol.for('[[HModule]]')]
const { $ } = v
const { start } = v.id
let { servingFolderInput, localServerInput, ignorePaths } = v.id
let localServer,
    servingFolder,
    ignores
localServerInput.on({
    change: updateLocalServerVariable
})
servingFolderInput.on({
    change: updateServingFolderVariable
})
ignorePaths.on({
    change: updateIgnorePathsVariable
})
function updateLocalServerVariable() {
    localStorage.server = localServer = localServerInput.matches(':valid') ? localServerInput.value : origin
}
function updateServingFolderVariable() {
    localStorage.folder = servingFolder = encodeURIComponent(servingFolderInput.value)
}
function updateIgnorePathsVariable() {
    ignores = (localStorage.ignores = ignorePaths.value).split('\n').filter(Boolean).map(o => {
        let { 0: r, 1: flags = '' } = o.split(/(?<!\\)\//)
        return RegExp(r, flags)
    })
}
updateLocalServerVariable()
updateServingFolderVariable()
updateIgnorePathsVariable()
let name = ''
let root = null
start.on({
    async $submit() {
        // try {
        root = await showDirectoryPicker()
        this.destroy()
        begin(root)
        // }
        // catch(e) {
        //     reportError(e)
        //     // prompt(e.name, e.message)
        // }
    }
})
const R = {
    ignore: /^\./,
    HTMLComment: /<!--\$\{(.*)\}-->/gs,
    editable: /^(?:dove|bun)\.(?!(?:js|html?|css|xml|json)$)/
}
const structure = {
    dynamic: {
        files: new Map,
        folders: new Map
    },
    folders: new Map,
    templates: new Set,
    files: new Map
}
async function begin(dir) {
    name = dir.name
    let wait = []
    console.log("Adding items...")
    for await (let item of traverse(dir)) {
        wait.push(resolve(item).then(path => {
            if (!ignores.some(willBeIgnored, path.pathname)) {
                structure.files.set(path = path.toString(), item)
                if (R.editable.test(item.name)) {
                    structure.templates.add(path)
                }
                console.debug(`Add %c${localise(path)}`, 'background-color:rgb(0, 255, 19, 0.2);')
            }
            else console.debug(`Ignoring ${localise(path)}`)
        }))
    }
    await Promise.all(wait)
    console.log("Starting...")
    observer = new FileSystemObserver(changed)
    observer.observe(dir, { recursive: true })
    await writeTemplates()
    console.log(`%cNow watching %c${name}%c for changes`, 'font-size:2em', 'color: cyan;font-size:2em;', 'font-size:2em;')
}
function localise(path, includeRoot) {
    return new URL((includeRoot && root.name !== servingFolder ? `${root.name}/` : '') + path, localServer)
}
async function changed(changes) {
    wrote.clear()
    for (let changed of changes) {
        let handle = changed.changedHandle,
            pathSegments = changed.relativePathComponents,
            path = pathSegments.join('/')
        if (handle) {
            if (handle.kind === 'file') {
                await mod(handle, pathSegments, changed.type, changed.relativePathMovedFrom)
            }
            else await modDirectory(handle, pathSegments, changed.type)
        }
        else {
            let t = localise(path, true)
            structure.files.delete(t.toString())
            await evalWatchers(pathSegments)
        }
    }
}
async function evalWatchers(segments) {
    let watchers = structure.dynamic.folders.get(segments.at(-2))
    if (watchers && watchers.size)
        await Promise.all(Array.from(watchers, soak))
}
function soak(o) { return evalFile(localise(o)) }
async function modDirectory(handle, pathSegments, type) {
    let path = pathSegments.join('/')
    switch (type) {

    }
}
async function mod(handle, pathSegments, type, from) {
    let path = pathSegments.join('/')
    switch (type) {
        case 'modified':
            console.log(`Modified ${path}`)
            if (R.editable.test(handle.name)) {
                await evalFile(await resolve(handle))
            }
            else {
                let observers = structure.dynamic.files.get(path)
                if (observers) await Promise.all(Array.from(observers, o => evalFile(localise(o))))
            }
            break
        case 'appeared': {
            console.log(`+ ${path}`)
            if (structure.files.has(path))
                // sometimes `modified` will incorrectly show up as `appeared` instead
                return mod(handle, pathSegments, 'modified')
            let url = (await root.resolve(handle)).slice(0, -1).join('/')
            let watchers = structure.dynamic.folders.get(url)
            if (R.editable.test(handle.name)) {
                structure.templates.add(localise(path, true))
            }
            if (watchers && watchers.size)
                await Promise.all(Array.from(watchers, o => evalFile(localise(o))))
            break
        }
        case 'moved': {
            let oldLoc = localise(from.join('/'), true)
            let newLoc = localise(pathSegments.join('/'), true)
            structure.files.delete(oldLoc.toString())
            structure.files.set(newLoc.toString(), handle)
            await evalWatchers(pathSegments)
            break
        }
    }
}
let observer
let wrote = new Set
async function writeTemplates() {
    console.time("write")
    for (let fileName of structure.templates) {
        await evalFile(new URL(fileName))
    }
    console.timeEnd("write")
}
async function evalFile(fileNameAsURL) {
    console.assert(fileNameAsURL instanceof URL)
    let url = fileNameAsURL
    let relativePath = new URL(`./${url.pathname.split('/').at(-1).replace(/^(?:dove|bun)\./, '')}`, url)
    if (structure.templates.has(url.toString()) && !wrote.has(relativePath.pathname)) {
        console.debug(`Eval ${fileNameAsURL.pathname}`)
        let { 0: fileHandle, 1: parentFolder } = await Promise.all([getHandle(url.pathname), getHandle(new URL(`./`, url).pathname)])
        await evalTemplateFile(fileHandle,
            url.pathname,
            relativePath.pathname,
            parentFolder,
            wrote
        )
    }
}
class Context extends Object.assign(function ContextProto() { }, { prototype: null }) {
    #path
    #folder
    #tempPath
    get tempPath() {
        return this.#tempPath
    }
    async ffmpeg(file, output, ...settings) {
        if (typeof file === 'string') file = await this.get(file)
        let { name } = file
        ffmpeg.FS.writeFile(name, new Uint8Array(await file.arrayBuffer()))
        await ffmpeg.exec('-i', name, output, ...settings)
        return ffmpeg.FS.readFile(output)
    }
    async overwrite(path, data) {
        let handle = await getHandle(path, this.#folder, true)
        let writer = await handle.createWritable({ mode: 'siloed' })
        try {
            await writer.write(data)
            return data.size ?? data.length
        }
        finally {
            await writer.close()
        }
    }
    // #wrote
    constructor(path, oldPath, folder) {
        super()
        this.#path = path
        this.#folder = folder
        this.#tempPath = oldPath
        // this.#wrote = wrote
    }
    exists(path) {
        let u = new URL(path, `${localServer}${this.#tempPath}`).toString()
        return structure.files.has(u) || structure.folders.has(u) || structure.folders.has(u + '/')
    }
    async inline(path) {
        let out = (await this.get(path))
        if (out.kind === 'directory') return out.toString()
        return out.text()
    }
    async get(path) {
        let resolved = await resolve(this.#folder), n
        try {
            n = await getHandle(new URL(path, resolved).pathname, root, false)
        }
        catch (e) {
            e.cause = ReferenceError(`Path not found: ${path}`, { cause: new URL(this.#tempPath, localServer).toString() })
            throw e
        }
        if (n.kind === 'file') {
            structure.dynamic.files.getOrInsert(path, new Set).add(this.#tempPath)
            await evalFile(new URL(path, `${localServer}${this.#path}`))
            return await n.getFile()
        }
        structure.dynamic.folders.getOrInsert(path, new Set).add(this.#tempPath)
        return n
    }
    get path() {
        return this.#path
    }
}
const codec = new class Codec {
    constructor() {
        Object.freeze(this)
    }
    encodeBase64 = btoa
    decodeBase64 = atob
    encodeBase64Safe(str) {
        return this.B642b(this.encode(str))
    }
    decodeBase64Safe(base64) {
        return this.decode(this.B642b(base64))
    }
    encode = TextEncoder.prototype.encode.bind(new TextEncoder)
    decode(buffer, options, { label, fatal, ignoreBOM }) {
        return new TextDecoder(label, { ignoreBOM, fatal }).decode(buffer)
    }
    encodeURI
    decodeURI
    encodeURIComponent
    decodeURIComponent
    toDataURL(blob) {
        let f = new FileReader
        let { resolve, reject, promise } = Promise.withResolvers()
        f.onload = () => resolve(f.result)
        f.onerror = () => reject(f.error)
        f.readAsDataURL(blob)
        return promise
    }
    #b2B64(byte) { return String.fromCodePoint(byte) }
    b2B64(bytes) {
        return btoa(bytes.map(this.#b2B64))
    }
    #B642b(b) { return b.codePointAt(0) }
    B642b(base64) {
        return Uint8Array.from(atob(base64), this.#B642b)
    }
}
Object.defineProperties(Context.prototype, {
    [Symbol.unscopables]: {
        value: {
            //non null proto is intentional
            eval: true,
            arguments: true
        }
    },
    Codec: {
        value: codec
    },
    localise: {
        value: localise
    },
    escapeHTML: {
        value(strings, ...subs) {
            if (typeof strings === 'string') return v.escapeHTML(strings)
            return v.escapeTagged(strings, ...subs)
        }
    },
    uneval: {
        value: uneval
    }
})
Object.defineProperty(FileSystemDirectoryHandle.prototype, 'toString', {
    async value() {
        return (await Array.fromAsync(await this.keys())).sort()
        // order is non-deterministic
    }
})
function minify(text, type, settings) {
    switch (type) {
        case 'text/javascript':
        case 'js':
            return Terser.minify_sync(text, settings).code
            break
        case 'text/css':
        case 'css':
            let sheet = text
            if (typeof sheet === 'string') sheet = rework.parse(sheet)
            return rework.stringify(sheet, { ...settings, compress: true })
        case 'text/html':
        case 'html':
            // this one is async!
            return HTMLMinifier.minify(text, { collapseBooleanAttributes: true, keepClosingSlash: false, removeAttributeQuotes: true, removeComments: true, removeScriptTypeAttributes: true, removeStyleLinkTypeAttributes: true, ...settings })
    }
    throw TypeError('Unsupported mime type!', { cause: type })
}
window.minify = minify
async function evalTemplateFile(fileHandle,
    oldPath,
    newPath,
    parentFolder) {
    let [inputFile, outputFileHandle] = await Promise.all([
        fileHandle.getFile(),
        getHandle(newPath, parentFolder, true)])
    try {
        var [inputText, outputText] = await Promise.all([inputFile.text(), outputFileHandle.getFile().then(o => o.text())])
        let context = new Context(newPath, oldPath, parentFolder)
        let text = inputText
        console.groupCollapsed(oldPath)
        await Promise.all(Array.from(inputText.matchAll(R.HTMLComment), async comment => {
            let tmp = comment[0]
            R.HTMLComment.lastIndex = 0
            if (R.HTMLComment.test(tmp)) {
                let code = comment[1].trim()
                let func = EVAL(code)
                let result = await func.call(context, comment.index)
                if (result === Object(result)) result = await result.toString()
                text = text.replaceAll(tmp, result ?? '')
            }
        }))
        text = await finishingTouches(text, inputFile.type, oldPath, newPath)
        if (text !== outputText) {
            var writer = await outputFileHandle.createWritable({ mode: 'siloed' })
            console.debug(`Write to ${localise(newPath)}`)
            await writer.write(text)
        }
        else queueMicrotask(console.debug.bind(console, `Skipped writing to %c${localise(newPath)}%c (output didn't change)`, 'background-color: rgb(255, 237, 0, 0.2);', ''))
        wrote.add(newPath)
    }
    catch (e) {
        console.groupEnd(oldPath)
        console.error(`Failed to write to ${newPath}`)
        throw e
    }
    finally {
        console.groupEnd(oldPath)
        writer && await writer.close()
    }
}
async function finishingTouches(text, type, oldPath, newPath) {
    switch (type) {
        case 'text/html': {
            let doc = new DOMParser().parseFromString(text, type)
            let hasBase = !!doc.head.querySelector('base')
            let base
            if (!hasBase) doc.head.prepend(base = $`<base href="${new URL('./', localise(newPath))}">`.valueOf())
            for (let node of doc.querySelectorAll('canvas,audio,head,body,html,video,picture,iframe,object,embed,progress,meter,select')) {
                node.normalize()
                for (let c of node.childNodes)
                    c.nodeType === 3 && !c.textContent.trim() && c.remove()
            }
            for (let style of doc.querySelectorAll('style')) {
                let txt = style.textContent
                txt.trim() && (style.textContent = minify(style.textContent, 'text/css'))
            }
            if (base) base.remove()
            for (let el of doc.querySelectorAll('[style]:not([style=""])')) {
                el.setAttribute('style', minify(`*{${el.getAttribute('style')}}`, 'text/css').slice(2, -1))
            }
            for (let media of doc.querySelectorAll('video:where([src], :has(source)), img[src], audio:where([src],:has(source))')) {
                // complete dis
            }
            return await minify((doc.doctype ? `<!DOCTYPE html>` : '') + doc.documentElement.outerHTML, type)
        }
            break
    }
    return text
}
Object.defineProperty(File.prototype, 'toString', {
    value() {
        return this.text()
    }
})
class Meta {
    constructor(blob) {
        this.size = blob.size
        this.type = blob.type
    }
}
class FileMeta extends Meta {
    constructor(blob) {
        super(blob)
        this.name = blob.name
        this.lastModified = blob.lastModified
    }
}
class AudioMeta extends FileMeta {
    constructor(blob, audio) {
        super(blob)
        this.duration = audio.duration
    }
}
class ImageMeta extends FileMeta {
    constructor(blob, image) {
        super(blob)
        this.width = image.naturalWidth
        this.height = image.naturalHeight
    }
}
class VideoMeta extends FileMeta {
    constructor(blob, video) {
        super(blob)
        this.width = video.videoWidth
        this.height = video.videoHeight
    }
}
Object.defineProperty(Blob.prototype, 'meta', {
    async value() {
        let src
        try {
            switch (this.type.split('/')[0]) {
                case 'image': {
                    let img = new Image
                    img.fetchPriority = 'high'
                    src = img.src = URL.createObjectURL(this)
                    await h.until(img, { resolve: 'load', reject: 'error' })
                    return new ImageMeta(this, img)
                }
                case 'audio': {
                    let audio = new Audio
                    audio.preload = 'metadata'
                    src = audio.src = URL.createObjectURL(this)
                    await h.until(audio, { resolve: 'loadedmetadata', reject: 'error' })
                    return new AudioMeta(this, audio)
                }
                case 'video': {
                    let video = document.createElement('video')
                    video.preload = 'metadata'
                    src = video.src = URL.createObjectURL(this)
                    await h.until(video, { resolve: 'loadedmetadata', reject: 'error' })
                    return new VideoMeta(this, video)
                }
            }
        }
        finally {
            src && URL.revokeObjectURL(src)
        }
    }
})
function EVAL(code) {
    let cache = EVAL.cache
    if (cache.has(code)) return cache.get(code)
    let out = Function(
        `with(this)return(async()=>{'use strict';${code}
})()`)
    cache.set(code, out)
    return out
}
EVAL.cache = new Map
setInterval(() => {
    console.debug('Clearing caches...')
    EVAL.cache.clear()
}, 1_000_000) // 16 mins
async function getHandle(path, base, create) {
    base ??= root
    if (path[0] === '/') {
        if (path.length === 1) return base
        path = path.substring(1)
    }
    let url = new URL(path, `${localServer}${base.name !== servingFolder ? '' : `/${base.name}/`}`).toString()
    if (structure.files.has(url)) return structure.files.get(url)
    let directions = path.split('/').filter(Boolean)
    let now = base
    if (directions.join('') === base.name) return base
    try {
        for (let i = 0, l = directions.length; i < l; ++i) {
            let d = directions[i]
            if (d === base.name) continue
            if (create && i === l - 1)
                return now[path.endsWith('/') ? 'getDirectoryHandle' : 'getFileHandle'](directions.at(-1), { create })
            now = await now.getDirectoryHandle(d)
        }
    }
    catch (e) {
        e.cause = path
        throw e
    }
    return now
}
async function resolve(item, rootHandle = root) {
    let a = await rootHandle.resolve(item)
    if (rootHandle.name !== servingFolder) a.unshift(root.name)
    if (item.kind === 'directory')
        a = a.with(-1, `${a.at(-1)}/`)
    return localise(a.join('/'))
}
async function* traverse(dir) {
    for await (let { 0: entryName, 1: handle } of dir.entries())
        if (!R.ignore.test(handle.name))
            if (handle.kind === 'directory') {
                structure.folders.set((await resolve(handle)).toString(), handle)
                yield* traverse(handle)
            }
            else yield handle
        else console.debug(`Ignoring ${handle.name}`)
}
function willBeIgnored(n) {
    return n.test(this)
}
function uneval(o) {
    // if (all.has(o)) return '(' + all.get(o) + ')'
    if (Array.isArray(o))
        return '[' + o.map(uneval).join(',') + ']'
    if (o === null) return 'null'
    if (typeof document !== 'undefined' && o instanceof HTMLAllCollection) return 'document.all'
    if (o instanceof WeakMap || o instanceof WeakSet) return `new ${o.constructor.name}`
    if (o instanceof RegExp)
        return `/${o.source}/${o.flags}`
    if (o instanceof Map) {
        if (!o.size) return `new Map`
        return `new Map([${Array.from(o, uneval)}])`
    }
    if (o instanceof Set) {
        if (!o.size) return `new Set`
        return `new Set(${Array.from(o, uneval)})`
    }
    switch (typeof o) {
        case 'number': {
            if (o !== o) return '0/0'
            if (o === 1 / 0) return '1/0'
            if (o === -1 / 0) return '-1/0'
            if (Object.is(o, -0)) return '-0'
            if (o.toExponential().length < o.toString().length) return o.toExponential()
        }
        default: return String(o)
        case 'bigint': return o + 'n'
        case 'function':
            if (o.toString().startsWith('class')) return o
            return (/^(?:async\s+)?function|=>.*(?:\{.*\})?$/s.test(o) ? o : 'function ' + o)
        case 'object': {
            return '{' + (Object.getPrototypeOf(o) === null ? '__proto__:null,' : '') + Reflect.ownKeys(Object(o)).map(key => {
                let out = ''
                let descriptor = Object.getOwnPropertyDescriptor(o, key)
                if (descriptor.set || descriptor.get) {
                    let s = []
                    let k = uneval(key)
                    descriptor.set && s.push(`${descriptor.set}`.replace(/^function /, `set ${k}`).replace(descriptor.set.name, ''))
                    descriptor.get && s.push(`${descriptor.get}`.replace(/^function /, `get ${k}`).replace(descriptor.get.name, ''))
                    return s.join(',')
                }
                let val = o[key]
                if (val === o) return ''
                if (typeof val === 'function') {
                    let v = val.toString()
                    if ((!/=>.*(?:\{.*\})?$/s.test(v) && !val.hasOwnProperty('prototype') && !v.endsWith('{ [native code] }')) || /^(?:Async)?GeneratorFunction$/.test(val.constructor.name)) {
                        // method syntax
                        return v
                    }
                }
                if (typeof key === 'symbol') out = `[${uneval(key)}]`
                else out = `${/^[\p{ID_Continue}$]+$/u.test(key) ? key : uneval(key)}`
                return out + `:${uneval(val)}`
            }).filter(o => o !== '').join(',') + '}'
        }
        case 'string': return `"${o.replace(/"/g, '\\"')}"`
        case 'undefined': return 'void 0'
        case 'symbol': {
            const syms = Object.getOwnPropertyNames(Symbol).filter(o => typeof Symbol[o] === 'symbol').map(o => Symbol[o])
            let desc = o.description
            if (syms.includes(o)) return desc
            let key = Symbol.keyFor(o)
            if (typeof key === 'string') return `Symbol.for(${uneval(key)})`
            return `Symbol(${uneval(`${desc}`)})`
        }
    }
}
window.s = structure