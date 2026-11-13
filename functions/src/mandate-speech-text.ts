/** Extract plain speech text from RTF without executing or rendering embedded objects. */
export function rtfSpeechText(input: string): string {
  if (!/^\{\\rtf/.test(input)) throw Error('Formato RTF não reconhecido.');
  if (input.length > 5000000) throw Error('Transcrição RTF excedeu o limite de leitura.');
  let state = { skip: false, uc: 1 }, fallback = 0;
  const stack: typeof state[] = [], out: string[] = [];
  const decoder = new TextDecoder('windows-1252');
  const emit = (text: string) => {
    if (fallback) { fallback--; return; }
    if (!state.skip) out.push(text);
  };
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (char === '{') { stack.push(state); state = { ...state }; continue; }
    if (char === '}') { state = stack.pop() || { skip: false, uc: 1 }; continue; }
    if (char !== '\\') { if (char !== '\n' && char !== '\r') emit(char); continue; }
    const next = input[++i];
    if (!next) break;
    if (next === '*') { state.skip = true; continue; }
    if (next === "'") {
      const hex = input.slice(i + 1, i + 3);
      if (/^[a-f0-9]{2}$/i.test(hex)) { emit(decoder.decode(Uint8Array.of(parseInt(hex,16)))); i += 2; }
      continue;
    }
    if ('\\{}'.includes(next)) { emit(next); continue; }
    if (next === '~') { emit(' '); continue; }
    if (!/[a-z]/i.test(next)) continue;
    const match = input.slice(i).match(/^([a-z]+)(-?\d+)? ?/i)!;
    i += match[0].length - 1;
    const word = match[1], value = Number(match[2]);
    if (['fonttbl','colortbl','stylesheet','info','pict','object','header','footer','filetbl','datastore','xmlnstbl','fldinst'].includes(word)) state.skip = true;
    else if (word === 'uc') state.uc = Math.max(0, Math.min(10, value));
    else if (word === 'u') { if (!state.skip) out.push(String.fromCharCode(value < 0 ? value + 65536 : value)); fallback = state.uc; }
    else if (word === 'bin' && Number.isSafeInteger(value) && value > 0) i += value;
    else if (['par','line'].includes(word)) emit('\n');
    else if (word === 'tab') emit(' ');
    else if (word === 'emdash') emit('—');
    else if (word === 'endash') emit('–');
  }
  return out.join('').replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n').trim();
}
