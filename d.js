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
const TEMPLATE_LIMITS = Object.freeze({
    maxExpressionLength: 2_000,
    maxAstNodes: 250,
    maxAstDepth: 24,
    maxCallsPerFile: 200,
    maxEvalTimeMs: 250
})
const TEMPLATE_BLOCKED_PROPERTIES = new Set(['__proto__', 'prototype', 'constructor'])
const TEMPLATE_BLOCKED_IDENTIFIERS = new Set(['globalThis', 'window', 'document', 'Function', 'eval'])
const SAFE_EXPR_CACHE = new Map
function getScopeSignature(scopeKeys) {
    return Array.from(scopeKeys).sort().join('\x1f')
}
function countAstStats(node, depth = 0, stats = { nodes: 0, depth: 0 }) {
    if (!node || typeof node !== 'object') return stats
    ++stats.nodes
    if (depth > stats.depth) stats.depth = depth
    for (let key in node) {
        let value = node[key]
        if (!value || key === 'start' || key === 'end' || key === 'loc') continue
        if (Array.isArray(value))
            for (let child of value) countAstStats(child, depth + 1, stats)
        else countAstStats(value, depth + 1, stats)
    }
    return stats
}
function createTemplateScope(context) {
    return Object.freeze({
        path: context.path,
        tempPath: context.tempPath,
        inline: context.inline.bind(context),
        get: context.get.bind(context),
        exists: context.exists.bind(context),
        overwrite: context.overwrite.bind(context),
        ffmpeg: context.ffmpeg.bind(context),
        escapeHTML: context.escapeHTML.bind(context),
        uneval: context.uneval,
        Codec: context.Codec,
        localise: context.localise
    })
}
function isPlainKey(node) {
    if (node.type === 'Identifier') return node.name
    if (node.type === 'Literal' && typeof node.value === 'string') return node.value
    return null
}
function assertSafeAst(node, scopeKeys) {
    switch (node.type) {
        case 'Literal':
        case 'TemplateElement':
            return
        case 'Identifier': {
            if (TEMPLATE_BLOCKED_IDENTIFIERS.has(node.name))
                throw Error(`Identifier "${node.name}" is not allowed in templates`)
            if (!(scopeKeys.has(node.name) || node.name === 'undefined' || node.name === 'NaN' || node.name === 'Infinity'))
                throw Error(`Unknown identifier "${node.name}" in template expression`)
            return
        }
        case 'ArrayExpression':
            return node.elements.forEach(el => el && assertSafeAst(el, scopeKeys))
        case 'ObjectExpression':
            return node.properties.forEach(prop => {
                if (prop.type !== 'Property' || prop.kind !== 'init' || prop.method || prop.shorthand || prop.computed)
                    throw Error('Only plain object literals are allowed in templates')
                let key = isPlainKey(prop.key)
                if (key == null || TEMPLATE_BLOCKED_PROPERTIES.has(key))
                    throw Error(`Object key "${key}" is not allowed in templates`)
                assertSafeAst(prop.value, scopeKeys)
            })
        case 'TemplateLiteral':
            node.expressions.forEach(exp => assertSafeAst(exp, scopeKeys))
            return
        case 'UnaryExpression':
            if (!['+', '-', '!', '~', 'typeof'].includes(node.operator))
                throw Error(`Unary operator "${node.operator}" is not allowed`)
            return assertSafeAst(node.argument, scopeKeys)
        case 'BinaryExpression':
            if (!['==', '!=', '===', '!==', '<', '<=', '>', '>=', '+', '-', '*', '/', '%', '**', '|', '&', '^', '<<', '>>', '>>>', 'in'].includes(node.operator))
                throw Error(`Binary operator "${node.operator}" is not allowed`)
            assertSafeAst(node.left, scopeKeys)
            assertSafeAst(node.right, scopeKeys)
            return
        case 'LogicalExpression':
            if (!['||', '&&', '??'].includes(node.operator))
                throw Error(`Logical operator "${node.operator}" is not allowed`)
            assertSafeAst(node.left, scopeKeys)
            assertSafeAst(node.right, scopeKeys)
            return
        case 'ConditionalExpression':
            assertSafeAst(node.test, scopeKeys)
            assertSafeAst(node.consequent, scopeKeys)
            assertSafeAst(node.alternate, scopeKeys)
            return
        case 'MemberExpression': {
            assertSafeAst(node.object, scopeKeys)
            if (node.computed) throw Error('Computed property access is not allowed in templates')
            if (node.property.type !== 'Identifier') throw Error('Invalid property access in template')
            if (TEMPLATE_BLOCKED_PROPERTIES.has(node.property.name))
                throw Error(`Property "${node.property.name}" is not allowed in templates`)
            return
        }
        case 'CallExpression':
            assertSafeAst(node.callee, scopeKeys)
            node.arguments.forEach(arg => assertSafeAst(arg, scopeKeys))
            return
        case 'ChainExpression':
            return assertSafeAst(node.expression, scopeKeys)
        default:
            throw Error(`Unsupported syntax "${node.type}" in template expression`)
    }
}
function compileTemplateExpr(expr, scopeKeys) {
    if (!globalThis.acorn?.parseExpressionAt)
        throw Error('Acorn parser is unavailable, cannot evaluate template expressions')
    let cacheKey = expr + '\x1e' + getScopeSignature(scopeKeys)
    if (SAFE_EXPR_CACHE.has(cacheKey)) return SAFE_EXPR_CACHE.get(cacheKey)
    if (expr.length > TEMPLATE_LIMITS.maxExpressionLength)
        throw Error(`Template expression exceeds max length (${TEMPLATE_LIMITS.maxExpressionLength})`)
    let ast = acorn.parseExpressionAt(expr, 0, { ecmaVersion: 'latest' })
    if (ast.end !== expr.length)
        throw Error('Template expression must contain exactly one expression')
    let stats = countAstStats(ast)
    if (stats.nodes > TEMPLATE_LIMITS.maxAstNodes)
        throw Error(`Template expression exceeds AST node limit (${TEMPLATE_LIMITS.maxAstNodes})`)
    if (stats.depth > TEMPLATE_LIMITS.maxAstDepth)
        throw Error(`Template expression exceeds AST depth limit (${TEMPLATE_LIMITS.maxAstDepth})`)
    assertSafeAst(ast, scopeKeys)
    SAFE_EXPR_CACHE.set(cacheKey, ast)
    return ast
}
function getProperty(object, key) {
    if (TEMPLATE_BLOCKED_PROPERTIES.has(key))
        throw Error(`Property "${key}" is blocked in template expressions`)
    return Reflect.get(object, key)
}
async function evaluateTemplateAst(node, scope, budget) {
    if (++budget.nodesVisited > TEMPLATE_LIMITS.maxAstNodes)
        throw Error(`Template evaluation exceeded node limit (${TEMPLATE_LIMITS.maxAstNodes})`)
    if (performance.now() - budget.start > TEMPLATE_LIMITS.maxEvalTimeMs)
        throw Error(`Template evaluation exceeded time limit (${TEMPLATE_LIMITS.maxEvalTimeMs}ms)`)
    switch (node.type) {
        case 'Literal': return node.value
        case 'Identifier':
            return node.name === 'undefined' ? undefined
                : node.name === 'NaN' ? NaN
                    : node.name === 'Infinity' ? Infinity
                        : getProperty(scope, node.name)
        case 'ArrayExpression': {
            let out = []
            for (let el of node.elements) out.push(el ? await evaluateTemplateAst(el, scope, budget) : undefined)
            return out
        }
        case 'ObjectExpression': {
            let out = {}
            for (let prop of node.properties) {
                let key = isPlainKey(prop.key)
                out[key] = await evaluateTemplateAst(prop.value, scope, budget)
            }
            return out
        }
        case 'TemplateLiteral': {
            let out = ''
            for (let i = 0; i < node.quasis.length; ++i) {
                out += node.quasis[i].value.cooked ?? ''
                if (i < node.expressions.length)
                    out += String(await evaluateTemplateAst(node.expressions[i], scope, budget))
            }
            return out
        }
        case 'UnaryExpression': {
            let argument = await evaluateTemplateAst(node.argument, scope, budget)
            switch (node.operator) {
                case '+': return +argument
                case '-': return -argument
                case '!': return !argument
                case '~': return ~argument
                case 'typeof': return typeof argument
            }
        }
        case 'BinaryExpression': {
            let left = await evaluateTemplateAst(node.left, scope, budget)
            let right = await evaluateTemplateAst(node.right, scope, budget)
            switch (node.operator) {
                case '==': return left == right
                case '!=': return left != right
                case '===': return left === right
                case '!==': return left !== right
                case '<': return left < right
                case '<=': return left <= right
                case '>': return left > right
                case '>=': return left >= right
                case '+': return left + right
                case '-': return left - right
                case '*': return left * right
                case '/': return left / right
                case '%': return left % right
                case '**': return left ** right
                case '|': return left | right
                case '&': return left & right
                case '^': return left ^ right
                case '<<': return left << right
                case '>>': return left >> right
                case '>>>': return left >>> right
                case 'in': return left in right
            }
        }
        case 'LogicalExpression': {
            let left = await evaluateTemplateAst(node.left, scope, budget)
            switch (node.operator) {
                case '||': return left || await evaluateTemplateAst(node.right, scope, budget)
                case '&&': return left && await evaluateTemplateAst(node.right, scope, budget)
                case '??': return left ?? await evaluateTemplateAst(node.right, scope, budget)
            }
        }
        case 'ConditionalExpression':
            return await evaluateTemplateAst(node.test, scope, budget)
                ? await evaluateTemplateAst(node.consequent, scope, budget)
                : await evaluateTemplateAst(node.alternate, scope, budget)
        case 'MemberExpression': {
            let object = await evaluateTemplateAst(node.object, scope, budget)
            if (node.optional && object == null) return undefined
            return getProperty(object, node.property.name)
        }
        case 'ChainExpression':
            return evaluateTemplateAst(node.expression, scope, budget)
        case 'CallExpression': {
            if (++budget.calls > TEMPLATE_LIMITS.maxCallsPerFile)
                throw Error(`Template evaluation exceeded call limit (${TEMPLATE_LIMITS.maxCallsPerFile})`)
            let thisArg = null
            let fn
            if (node.callee.type === 'MemberExpression') {
                thisArg = await evaluateTemplateAst(node.callee.object, scope, budget)
                if (node.callee.optional && thisArg == null) return undefined
                fn = getProperty(thisArg, node.callee.property.name)
            }
            else fn = await evaluateTemplateAst(node.callee, scope, budget)
            if (node.optional && fn == null) return undefined
            if (typeof fn !== 'function') throw TypeError('Attempted to call a non-function in template expression')
            let args = []
            for (let arg of node.arguments) args.push(await evaluateTemplateAst(arg, scope, budget))
            return await Reflect.apply(fn, thisArg, args)
        }
    }
    throw Error(`Unsupported syntax "${node.type}" in template evaluator`)
}
async function evaluateTemplateExpression(code, scope, offset, path, budget) {
    let scopeKeys = new Set(Reflect.ownKeys(scope).filter(k => typeof k === 'string'))
    let ast
    try {
        ast = compileTemplateExpr(code, scopeKeys)
    }
    catch (e) {
        throw new SyntaxError(`[template] ${path}:${offset}: ${e.message}`, { cause: e })
    }
    return evaluateTemplateAst(ast, scope, budget)
}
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
        let scope = createTemplateScope(context)
        let budget = {
            calls: 0,
            nodesVisited: 0,
            start: performance.now()
        }
        let text = inputText
        console.groupCollapsed(oldPath)
        await Promise.all(Array.from(inputText.matchAll(R.HTMLComment), async comment => {
            let tmp = comment[0]
            R.HTMLComment.lastIndex = 0
            if (R.HTMLComment.test(tmp)) {
                let code = comment[1].trim()
                let result = await evaluateTemplateExpression(code, scope, comment.index, oldPath, budget)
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
