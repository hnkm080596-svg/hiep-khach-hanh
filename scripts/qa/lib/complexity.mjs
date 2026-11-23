// Lightweight TypeScript/JS cognitive complexity and LOC analyzer.

import { blankCommentsAndStrings, extractVueScripts } from './file-walk.mjs'

const CONTROL_WORDS = new Set(['if', 'else', 'for', 'while', 'do', 'switch', 'catch'])
const NESTING_WORDS = new Set(['for', 'while', 'do', 'switch', 'catch'])
const NON_METHOD_PREV = new Set([
  '.',
  'new',
  'return',
  'throw',
  'await',
  '=',
  ':',
  '(',
  ',',
  '&&',
  '||',
  '??',
  '?',
  '+',
  '-',
  '!',
])

export function tokenize(code) {
  const tokens = []
  let line = 1
  for (let i = 0; i < code.length; ) {
    const ch = code[i]
    if (ch === '\n') {
      line++
      i++
    } else if (/\s/.test(ch)) {
      i++
    } else if ('&|?>.'.includes(ch) && ['&&', '||', '??', '=>', '?.'].includes(code.slice(i, i + 2))) {
      tokens.push({ type: 'op', value: code.slice(i, i + 2), line })
      i += 2
    } else if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1
      while (j < code.length && /[A-Za-z0-9_$]/.test(code[j])) j++
      tokens.push({ type: 'word', value: code.slice(i, j), line })
      i = j
    } else if (/[0-9]/.test(ch)) {
      let j = i + 1
      while (j < code.length && /[0-9._xXa-fA-F]/.test(code[j])) j++
      tokens.push({ type: 'num', value: code.slice(i, j), line })
      i = j
    } else {
      tokens.push({ type: 'punct', value: ch, line })
      i++
    }
  }
  return tokens
}

function skipParens(tokens, idx) {
  if (tokens[idx]?.value !== '(') return idx
  let depth = 1
  let k = idx + 1
  while (k < tokens.length && depth > 0) {
    if (tokens[k].value === '(') depth++
    else if (tokens[k].value === ')') depth--
    k++
  }
  return k
}

function findBodyAfterSignature(tokens, afterParenIdx) {
  let k = afterParenIdx
  if (tokens[k]?.value !== ':') return tokens[k]?.value === '{' ? k : -1
  k++
  let paren = 0
  let brace = 0
  let bracket = 0
  while (k < tokens.length) {
    const v = tokens[k].value
    if (v === '(') paren++
    else if (v === ')') paren = Math.max(0, paren - 1)
    else if (v === '[') bracket++
    else if (v === ']') bracket = Math.max(0, bracket - 1)
    else if (v === '{' && paren === 0 && bracket === 0) {
      if (brace === 0) {
        let probe = k + 1
        for (let pb = 1; probe < tokens.length && pb > 0; probe++) {
          if (tokens[probe].value === '{') pb++
          else if (tokens[probe].value === '}') pb--
        }
        const after = tokens[probe]?.value
        if (after === '{' || after === '|' || after === '&') {
          k = probe
          continue
        }
        return k
      }
      brace++
    } else if (v === '}' && brace > 0) brace--
    else if (v === ';' && paren === 0 && brace === 0 && bracket === 0) return -1
    k++
  }
  return -1
}

function detectFunctionHeader(tokens, i, startLineOffset) {
  const tok = tokens[i]
  const val = tok.value
  const prevVal = tokens[i - 1]?.value

  if (tok.type === 'word' && val === 'function') {
    let name = '<anonymous>'
    let cursor = tokens[i + 1]?.value === '*' ? i + 2 : i + 1
    if (tokens[cursor]?.type === 'word') {
      name = tokens[cursor].value
      cursor++
    }
    if (tokens[cursor]?.value === '(') {
      const bodyIdx = findBodyAfterSignature(tokens, skipParens(tokens, cursor))
      if (bodyIdx >= 0) return { name, line: startLineOffset + tok.line - 1, bodyIdx }
    }
    return null
  }
  if (
    tok.type === 'word' &&
    !CONTROL_WORDS.has(val) &&
    tokens[i + 1]?.value === '(' &&
    (!prevVal || !NON_METHOD_PREV.has(prevVal))
  ) {
    const bodyIdx = findBodyAfterSignature(tokens, skipParens(tokens, i + 1))
    if (bodyIdx >= 0) return { name: val, line: startLineOffset + tok.line - 1, bodyIdx }
  }
  if (val === '=>' && tokens[i + 1]?.value === '{') {
    const name =
      tokens[i - 2]?.value === '=' && tokens[i - 3]?.type === 'word' ? tokens[i - 3].value : '<arrow>'
    return { name, line: startLineOffset + tok.line - 1, bodyIdx: i + 1 }
  }
  return null
}

function isTernaryToken(tokens, idx) {
  const prev = tokens[idx - 1]?.value
  const next = tokens[idx + 1]?.value
  if (next === ':' || next === ',' || next === ')' || next === '.') return false
  return !(prev === '(' || prev === ',' || prev === ':')
}

export function measureFunctionsInBlock(code, startLineOffset) {
  const tokens = tokenize(blankCommentsAndStrings(code))
  const functions = []
  const scopeStack = []
  const braceStack = []
  const st = { elseIf: false, nestOpen: false, parenDepth: 0, pendingFn: null }

  const activeFn = () => (scopeStack.length > 0 ? scopeStack[scopeStack.length - 1] : null)

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    const val = tok.value
    const fn = activeFn()

    const hdr = detectFunctionHeader(tokens, i, startLineOffset)
    if (hdr) {
      st.pendingFn = hdr
      if (val === 'function' || val === '=>') continue
    }

    if (fn) {
      if (st.nestOpen) {
        if (val === '(') st.parenDepth++
        else if (val === ')') st.parenDepth = Math.max(0, st.parenDepth - 1)
      }
      if (tok.type === 'word' && val === 'if') {
        fn.complexity += st.elseIf ? 1 : 1 + fn.nesting
        st.elseIf = false
        fn.lastLogical = ''
        st.nestOpen = true
        st.parenDepth = 0
        continue
      }
      if (tok.type === 'word' && val === 'else') {
        if (tokens[i + 1]?.value === 'if') st.elseIf = true
        else {
          fn.complexity += 1
          st.nestOpen = true
          st.parenDepth = 0
        }
        fn.lastLogical = ''
        continue
      }
      if (tok.type === 'word' && NESTING_WORDS.has(val)) {
        fn.complexity += 1 + fn.nesting
        fn.lastLogical = ''
        st.nestOpen = true
        st.parenDepth = 0
        continue
      }
      if (val === '?' && isTernaryToken(tokens, i)) {
        fn.complexity += 1 + fn.nesting
        fn.lastLogical = ''
        continue
      }
      if (val === '&&' || val === '||' || val === '??') {
        if (fn.lastLogical !== val) {
          fn.complexity += 1
          fn.lastLogical = val
        }
        continue
      }
      if (val === ';' || val === ',' || val === '=') {
        fn.lastLogical = ''
        if (st.parenDepth === 0) st.nestOpen = false
      }
    }

    if (val === '{') {
      if (st.pendingFn && st.pendingFn.bodyIdx === i) {
        const frame = {
          name: st.pendingFn.name,
          line: st.pendingFn.line,
          complexity: 0,
          nesting: fn ? fn.nesting + 1 : 0,
          lastLogical: '',
        }
        st.pendingFn = null
        st.nestOpen = false
        st.parenDepth = 0
        scopeStack.push(frame)
        functions.push(frame)
        braceStack.push({ type: 'fn', nestInc: false })
        continue
      }
      const nestInc = Boolean(fn && st.nestOpen && st.parenDepth === 0)
      if (st.parenDepth === 0) st.nestOpen = false
      if (nestInc && fn) fn.nesting += 1
      braceStack.push({ type: 'block', nestInc })
    } else if (val === '}') {
      const popped = braceStack.pop()
      if (popped?.type === 'fn') scopeStack.pop()
      else if (popped?.nestInc && fn) fn.nesting = Math.max(0, fn.nesting - 1)
    }
  }
  return functions
}

export function analyzeFileMetrics(relPath, rawSource) {
  const loc = rawSource.length === 0 ? 0 : rawSource.split(/\r?\n/).length
  const blocks = relPath.endsWith('.vue')
    ? extractVueScripts(rawSource)
    : [{ code: rawSource, startLine: 1 }]
  const functions = []
  for (const b of blocks) functions.push(...measureFunctionsInBlock(b.code, b.startLine))
  return { file: relPath, loc, functions }
}
