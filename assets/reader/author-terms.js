// 글쓴이가 스스로 용어라고 표시한 말을 뽑는다: 한국어(English[, ABBR]) · English(한국어) · 풀어 쓴 약어 · 주제어 줄.
// 의존성 없는 순수 함수. 브라우저에서는 전역 ReaderAuthorTerms, Node 에서는 require 로 쓴다.
// 반환: [{ ko, en, abbr, kind, start, end }] — start/end 는 용어가 시작하는 자리와 닫는 괄호 뒤(주제어는 그 낱말 끝).
// opts.isCommonWord(소문자 영어 낱말) 을 주면 인명·지명을 더 잘 거른다("푸코(Foucault)" 처럼 소문자로는 안 쓰이는 말).
(function (root) {
  "use strict";
  const ABBR = /^(?=.*[A-Z].*[A-Z0-9]|.*[a-z][A-Z]{1,})[A-Za-z][A-Za-z0-9]*(?:[-/&+][A-Za-z0-9]+)*$/;
  const isAbbr = (s) => s.length >= 2 && s.length <= 10 && ABBR.test(s) && !/^[A-Z][a-z]{3,}[A-Z]?[a-z]*$/.test(s) && !/^(?:Mc|Mac|De|Le|La|Di)[A-Z][a-z]+$/.test(s);
  const EN_PHRASE = /^[A-Za-z0-9][A-Za-z0-9'’.\-\/ ]*[A-Za-z0-9+]$/;
  const FUNC = new Set("of the a an and for in on to by with at from or de la von van".split(" "));
  const UNITS = new Set("mm cm km nm um kg mg ug ng pg ml dl ul min sec hr hrs ms hz khz mhz ghz kw mw gw kwh mwh kv mv kpa mpa gpa pa ppm ppb rpm db dba lux mol mmol kcal kj cal bp kb mb gb tb kda usd krw won wt vol year years month months week weeks day days hour hours minute minutes second seconds times points score point age ea ha bar psi wt% atm lx cd ph".split(" "));
  // 연구마다 다른 표지(집단·성별·전후·표 번호)와 통계 기호
  const LABELS = new Set("male female men women man woman boys girls yes no pre post before after total mean average min max median range other others group table figure fig model study case step stage phase type level part chapter type i ii iii iv v vi vii viii ix x xi xii sum ns sig ref none high low left right top bottom input output".split(" "));
  const STAT_SYMBOLS = new Set("SD SE CI OR RR HR df DF NS Sig VIF AVE CR R2 SS MS ES IQR M SEM".split(" "));
  const ORG_EN = /\b(?:organi[sz]ation|association|university|college|institute|ministry|agency|committee|commission|corporation|corp|company|inc|ltd|co|bank|union|council|department|center|centre|foundation|society|office|bureau|administration|authority|hospital|museum|school|party|press|journal|league|federation|act|republic|kingdom|states|korea|seoul|japan|china|america|dynasty|province|county|city|street|river|island|village|project|conference|summit|agreement|convention|treaty|protocol|festival|award|prize)\b/i;
  const ORG_KO = /(?:기구|협회|대학교|대학|연구원|연구소|위원회|학회|재단|공사|공단|은행|기업|회사|정부|연합|연맹|기관|센터|병원|박물관|미술관|방송|신문|학교|교육부|환경부|복지부|통일부|국방부|법무부|사무국|관리국|식약처|질병청|통계청|진흥원|평가원|개발원|정보원|회의|총회|재판소|법원|거래소|공항|인터내셔널|협정|협약|조약|의정서|공화국|왕국|제국|왕조|지역|반도|대륙|바다|도시|마을|시대|영화제|올림픽|월드컵|주식회사|㈜|당|사건|전쟁|법률|법안|특별법|기본법|미국|영국|일본|중국|독일|프랑스|러시아|인도|호주|캐나다|한국|북한|대한민국|유럽|아시아|아프리카|서울|부산)$/;
  const ORG_ABBR = new Set("OECD WHO UN EU NATO WTO IMF UNESCO UNICEF FDA EPA IOC FIFA UEFA KBS MBC SBS EBS NASA NIH CDC ILO ICJ ICC IAEA IPCC ISO IEC IEEE ASEAN APEC UNDP UNEP UNHCR FTC FBI CIA NSA USA US UK ROK DPRK PRC GCF ADB WB AIIB KDI KOICA KICE KISA KEPCO LH EC EFTA NAFTA WIPO ITU ICAO IMO FAO KOSIS KCI RISS DBPIA SPSS AMOS SAS STATA MATLAB LISREL WTCC IFRC ICRC BTS LG SK KT CJ GM IBM".split(" "));
  const BRANDS = /^(?:Zoom|YouTube|Netflix|Google|Facebook|Instagram|Twitter|TikTok|Apple|Amazon|Samsung|Naver|Kakao(?:Talk)?|Tesla|World Vision)$/i;
  const SPECIES_EPITHET = /(?:us|is|a|um|ensis|ii|i|ae|es|on|ax|ans|ens|yi|ys)$/;
  const GIVEN = new Set("john james robert michael william david richard joseph thomas charles paul mark george kenneth edward jean pierre michel jacques gilles louis henri friedrich karl carl johann immanuel martin max walter hans georg ludwig albert sigmund alfred peter simon daniel anna mary maria elizabeth virginia emily jane alice judith susan hannah julia sarah margaret frank arthur henry adam andrew stephen steven eric jonathan benjamin samuel ralph roland claude emmanuel marcel franz leo lev anton igor le st saint san new los santa kim lee park choi jung".split(" "));

  // ---- 한국어 쪽 왼쪽 경계 ----
  // 조사·어미로 끝난 앞 낱말에서 멈춘다. 같은 글자로 끝나는 명사(효과·차이·평가·회로)는 예외.
  const KEEP_TAIL = /(?:효과|결과|성과|학과|교과|내과|외과|통과|부과|초과|사과|경과|차이|높이|깊이|길이|넓이|놀이|어린이|나이|풀이|쓰기|평가|국가|증가|작가|참가|부가|휴가|대가|원가|주가|물가|단가|불가|첨가|추가|전문가|회로|도로|경로|진로|통로|항로|선로|수로|피로|대로|미로|활로|원자로|보행로|마을|가을|노을|기와|정의|주의|회의|협의|합의|강의|논의|동의|상의|결의|유의|고의|모의|심의|의의|편의|호의|창의|제한|무한|권한|극한|상한|하한|기한|최소한|최대한|북한|남한|유한|시한|국한)$/;
  const STOP_WORD = new Set("및 또는 혹은 즉 그리고 등 등의 이른바 소위 특히 본 각 이 그 저 한 두 세 네 여러 모든 어떤 이런 그런 같은 다른 새로운 주요 다양한 기존 해당 전체 일부 최근 국내 국외 국내외 특정 대표적 각종 우리 현재 실제 관련 이후 이전 결과 연구 분석 방법 사용 이용 활용 적용 대상 기반의 경우 인해 향후 그러나 하지만 있어 있어서 따라서 함께 아닌 서론 결론 때 것 수 중 후 전 내 외 간 별 바로 먼저 다음 첫째 둘째 셋째 넷째 첫 번째 두 세번째 하나 하나인 총 약 매우 더 가장 또한 또 있는 없는 따른 통한 위한 대한 관한 의한 인한 속 안 밖 위 아래 서양 동양 개념인 개념 용어인 이론인 가령 예컨대 예를 들어 들면 반면 한편 여기서 이때 특별히 이미 주로 보통 흔히 일종의 지칭하는 이르는 불리는 알려진 라는 이라는 란 이란".split(" "));
  const STOP_END = /(?:에서|에게|으로|로써|로서|부터|까지|처럼|보다|이나|이며|하며|하고|하여|해서|되어|되고|이고|라고|라는|이란|이라|통해|위해|대해|의해|따라|따른|통한|위한|대한|관한|의한|인한|하는|되는|있는|없는|않는|가는|오는|주는|받는|지는|시킨|시키는|적인|중인|하나인|같은|많은|높은|낮은|작은|좋은|하게|되게|적으로|도록|하기|되기|별로|이들|였던|했던|되었던|된|될|할|런|려는|하였다|이다|한다|된다|있다|였다|했다|면|지만|거나|든지|은|는|을|를|와|에|의|과|이|가|로|한|던|인데|는데|동안|만약)$/;
  const isStop = (w) => STOP_WORD.has(w) || (STOP_END.test(w) && !KEEP_TAIL.test(w)) || /^\d+(?:[.,]\d+)?(?:명|개|월|일|년|회|차|세|인|종|가지|편|건|주|%)?(?:의|을|를|은|는|이|가)?$/.test(w);
  const COPULA = (w) => /[가-힣]{2,}인$/.test(w) && !/(?:장애인|외국인|한국인|국인|디자인|라인|도메인|체인|카인|카페인|피페린|원인|요인|확인|승인|개인|노인|성인|부인|승인|혼인|법인|본인|타인|상인|군인|시인)$/.test(w);
  const HARD_PUNCT = /[.,;:()[\]{}<>〈〉《》「」『』"“”‘’'?!…→←↔=~∼|※●○■□▶◆①-⑳*]/;

  // text[end) 바로 앞에 놓인 한국어 이름. maxWords: 영어 쪽이 허락하는 낱말 수, budget: 이만큼 음절이 차면 더 붙이지 않는다.
  function koreanBefore(text, end, maxWords, budget, allowOf, en) {
    const quote = /[’”'"]\s?$/.exec(text.slice(Math.max(0, end - 2), end));
    if (quote) {
      const m = /[‘“'"]([^‘“'"’”\n]{2,30})[’”'"]\s?$/.exec(text.slice(Math.max(0, end - 36), end));
      if (!m || !/[가-힣]/.test(m[1]) || STOP_END.test(m[1]) && !KEEP_TAIL.test(m[1])) return null;
      if (m[1].trim().split(/\s+/).length > maxWords + 1) return null;
      const s = end - m[0].length + 1;
      return { ko: m[1].replace(/\s+/g, " ").trim(), start: s, quoted: true };
    }
    let i = end;
    while (i > 0 && /\s/.test(text[i - 1])) i--;
    if (end - i > 1) return null;
    const words = [];
    let start = i, syllables = 0, clipped = false;
    while (words.length < maxWords && i > 0) {
      let a = i;
      while (a > 0 && !/\s/.test(text[a - 1]) && i - a < 25) a--;
      let w = text.slice(a, i), cut = -1;
      for (let k = w.length - 1; k >= 0; k--) if (HARD_PUNCT.test(w[k])) { cut = k; break; }
      if (cut >= 0) { w = w.slice(cut + 1); a += cut + 1; }
      w = w.replace(/^[·\-–—•\s]+/, (x) => { a += x.length; return ""; });
      if (!w) break;
      const first = words.length === 0;
      if (w === "후" && /외상\s*$/.test(text.slice(0, a))) { words.unshift("외상 후"); start = text.lastIndexOf("외상", a); break; } // 외상 후 스트레스 장애
      if (first) {
        if (!/[가-힣]$/.test(w) || (STOP_WORD.has(w) && w !== "분석" && w !== "기반의") || /^\d+(?:명|개|월|일|년|회|차|세|가지|편|건|주)$/.test(w)) return null;
        if (/[가-힣]{2,}다$/.test(w) || /[가-힣]{2,}적$/.test(w) && !/(?:목적|업적|기적|유적|표적|실적|면적|누적|추적|체적|용적|축적|이적|서적|국적|공적|사적|족적|행적)$/.test(w)) return null;
        if (/(?:하는|되는|있는|없는|하고|하며|에서|으로|에게|까지|부터|적인|하여|되어|된|했다|이다|한다|높은|낮은|많은|적은|같은|다른|새로운|토대로|기초로|않는|면서|를|을)$/.test(w) && !KEEP_TAIL.test(w)) return null;
      } else if ((isStop(w) || COPULA(w)) && !(allowOf && /[가-힣]의$/.test(w) && words.length < maxWords)) {
        // 꾸미는 말에서 멈췄다. 영어도 -ed 로 꾸미면(Planned Behavior) 이름의 일부이고, 아니면 잘렸을 수 있다고 표시한다.
        if (/(?:된|한)$/.test(w) && !STOP_WORD.has(w) && /[a-z]{3,}ed\b/.test(en)) { words.unshift(w); start = a; }
        else clipped = /(?:된|한|하는|되는|있는|없는|적인|의|과|와)$/.test(w) && !STOP_WORD.has(w);
        break;
      }
      else if (!/[가-힣A-Za-z]/.test(w)) break;
      words.unshift(w);
      start = a;
      syllables += (w.match(/[가-힣]/g) || []).length + (w.match(/[A-Za-z]+/g) || []).length * 2;
      if (cut >= 0 || syllables >= budget) break;
      let b = a;
      while (b > 0 && /\s/.test(text[b - 1])) b--;
      if (a - b > 2 || /\n\s*\n/.test(text.slice(b, a))) break;
      i = b;
    }
    if (!words.length) return null;
    if (words.length > 1 && /^[가-힣]$/.test(words[0])) return null; // 줄바꿈에 잘린 조각(근\n거 기반)
    // 첫머리가 "~의"로 시작하면 떼어 낸다("우리나라의 저출산")
    while (words.length > 1 && /의$/.test(words[0]) && !KEEP_TAIL.test(words[0]) && !allowOf) { start += words[0].length + 1; words.shift(); }
    const ko = words.join(" ");
    return /[가-힣]/.test(ko) && ko.replace(/[^가-힣A-Za-z0-9]/g, "").length >= 2 ? { ko, start, syllables, clipped } : null;
  }

  const enWords = (s) => s.split(/[\s\-/]+/).filter((w) => w && !FUNC.has(w.toLowerCase()));

  function isProperNoun(en, ko, isCommonWord) {
    const words = enWords(en);
    if (!words.length) return true;
    const capital = words.filter((w) => /^[A-Z]/.test(w)).length === words.length;
    if (ORG_EN.test(en) && (capital || /\b(?:of|the)\b/i.test(en) && /^[A-Z]/.test(en)) && !/(?:권|론|이론|모형|모델|효과)$/.test(ko || "")) return true;
    if (ko && ORG_KO.test(ko.replace(/\s/g, "")) && capital) return true;
    if (!capital) return false;
    if (!ko && /^(?:National|Korean?|American|European)\b/.test(en)) return true;
    if (BRANDS.test(en)) return true;
    if (words.length >= 2 && words.length <= 4 && GIVEN.has(words[0].toLowerCase()) && !(isCommonWord && words.slice(1).every((w) => isCommonWord(w.toLowerCase())))) return true;
    if (isCommonWord && words.every((w) => !isCommonWord(w.toLowerCase().replace(/['’]s$/, "")) && !isAbbr(w)) && !(words.length === 1 && /(?:ism|ian|tion|ity|ics|logy)$/i.test(en))) return true;
    if (isCommonWord && words.length >= 2) { // "Ana Lily Amirpour": 끝 낱말과 절반 이상이 소문자로 안 쓰이는 말
      const odd = words.map((w) => !isCommonWord(w.toLowerCase().replace(/['’]s$/, "")) && !isAbbr(w));
      if (odd[odd.length - 1] && odd.filter(Boolean).length * 2 >= odd.length && !/(?:ism|tion|ity|ics|logy)$/i.test(en)) return true;
    }
    return false;
  }
  function isSpecies(en, isCommonWord) {
    const m = /^([A-Z][a-z]+|[A-Z]\.)\s+([a-z]{3,})(?:\s|$)/.exec(en);
    return !!m && SPECIES_EPITHET.test(m[2]) && (m[1].endsWith(".") || !isCommonWord || !isCommonWord(m[1].toLowerCase()));
  }

  // 괄호 안 글 → { en, abbr } 또는 null
  function parseEnglishInner(raw, isCommonWord) {
    let s = raw.replace(/([a-z])-\s*\n\s*([a-z])/g, "$1$2").replace(/\s+/g, " ").trim();
    s = s.replace(/\(\s*([^()]*)\)/g, ", $1").replace(/(?:이하|약칭|약어|영문|영어|일명|또는|즉)\s*[,:]?\s*/g, " ").replace(/['"“”‘`]/g, "").replace(/(\w)’(?!s\b)/g, "$1");
    s = s.replace(/[㐀-鿿豈-﫿]+(?:\s*[㐀-鿿])*/g, "").replace(/\s+/g, " ").replace(/^[\s,;:]+|[\s,;:.]+$/g, "").trim();
    if (!/^[A-Za-z0-9]/.test(s) || /[가-힣]/.test(s) || !/[A-Za-z]{2}/.test(s)) return null;
    if (/(?:1[89]|20)\d{2}/.test(s) || /[=<>≤≥±%×~∼°℃$㎎㎏㎝]/.test(s) || /\bet al|&|\be\.?g\b|\bi\.?e\b|^ex[:. ]|\bvs\b|www|http|@/i.test(s)) return null;
    const parts = s.split(/\s*[,;:]\s*|\s+[-–—]\s+/).filter(Boolean);
    if (parts.length > 2) return null;
    let en = "", abbr = "";
    for (const p of parts) {
      if (isAbbr(p) && !abbr) abbr = p;
      else if (EN_PHRASE.test(p) && !en) en = p;
      else return null;
    }
    if (!en && !abbr) return null;
    if (en && abbr && (isAbbr(en) || !/[a-z]/.test(en) || !enWords(en).some((w) => w[0].toLowerCase() === abbr[0].toLowerCase()))) return null; // 항목 나열(SOD, DPPH)
    if (en && !/[a-z]/.test(en) && (/\d/.test(en) || enWords(en).some((w) => w.length <= 4))) return null;
    if (abbr && !en && (STAT_SYMBOLS.has(abbr) || /^[A-Z]\d+$/.test(abbr) || UNITS.has(abbr.toLowerCase()) || /^[a-z]+\/|\/[a-zA-Z]{1,3}\d?$/.test(abbr) && /^(?:[munkM]?[gLlmsWJN]|kcal|ea|IU|U)\//.test(abbr))) return null;
    if (en) {
      const w = enWords(en);
      if (!w.length || w.length > 7 || en.length > 70 || en.replace(/[^A-Za-z]/g, "").length < 3) return null;
      if (w.every((x) => UNITS.has(x.toLowerCase()) || LABELS.has(x.toLowerCase()) || /^\d+$/.test(x))) return null;
      if (/^(?:[munkM]?[gLlmsWJN]|kcal|ea|IU|U|mmol|mol)\/\S+$/.test(en)) return null;
      if (/\b(?:table|fig|figure|appendix|class|model|stage|grade|type|phase)\.?\s?[\dIVX]/i.test(en) || /\sspp?$/.test(en) || /\d\.\d/.test(en)) return null;
      if (/^(?:table|fig|figure|model|study|chapter|type|group|case)\b[\s.]*[\dIVXA-Z]*$/i.test(en)) return null;
      if (/\b(?:is|are|was|were|we|i|you|my|your|he|she|they|it|do|does|did|have|has|this|that)\b/i.test(en) || /\.\s/.test(en)) return null;
      if (/^[A-Z](?:\.\s?[A-Z])*\.\s?[A-Z][a-z]+$/.test(en) || isSpecies(en, isCommonWord)) return null;
    }
    return { en, abbr };
  }

  // 약어의 글자가 풀어 쓴 말의 낱말 머리글자에서 차례로 나오는가(Schwartz–Hearst 를 줄인 것)
  function longFormFor(abbr, before) {
    const letters = abbr.replace(/[^A-Za-z0-9]/g, "").replace(/s$/, "");
    if (letters.length < 2) return null;
    const words = before.match(/[A-Za-z0-9][A-Za-z0-9'’]*/g) ? [...before.matchAll(/[A-Za-z0-9][A-Za-z0-9'’]*/g)] : [];
    const tail = words.slice(-(letters.length + 4));
    let best = null;
    for (let k = tail.length - 1; k >= 0; k--) {
      if (tail[k][0][0].toLowerCase() !== letters[0].toLowerCase()) continue;
      if (FUNC.has(tail[k][0].toLowerCase())) continue;
      const long = before.slice(tail[k].index).trim();
      if (/[^A-Za-z0-9'’\-/ \n]/.test(long)) break;
      const ws = enWords(long);
      let li = 0;
      for (const w of ws) { // 낱말마다 머리글자 하나는 맞아야 하고 안쪽 글자도 이어서 쓸 수 있다
        let used = 0;
        for (const ch of w.toLowerCase()) {
          if (li < letters.length && ch === letters[li].toLowerCase() && (used > 0 || ch === w[0].toLowerCase())) { li++; used++; }
          else if (used === 0) break;
        }
      }
      const initials = ws.filter((w, i2) => letters.toLowerCase().includes(w[0].toLowerCase())).length;
      if (li >= letters.length && initials >= ws.length - 1 && ws.length <= letters.length + 1 && long.length > abbr.length + 2) { best = { en: long.replace(/\s+/g, " "), offset: tail[k].index }; break; }
    }
    return best;
  }

  const KEYWORD_LINE = /^[^\w가-힣\n]{0,3}(key\s*-?\s*words?|index\s+terms|주\s*제\s*어|주\s*요\s*어|핵\s*심\s*어|핵\s*심\s*단\s*어|중\s*심\s*단\s*어|색\s*인\s*(?:단\s*)?어|검\s*색\s*어)\s*(?:\([^)\n]{0,20}\))?\s*[:：;\-–]?\s*(.*)$/gim;
  function keywordItems(text) {
    const out = [];
    for (const m of text.matchAll(KEYWORD_LINE)) {
      let body = m[2], bodyStart = m.index + m[0].length - m[2].length;
      if (body && !/[:：;\-–]\s*$/.test(m[0].slice(0, m[0].length - body.length)) && /^[은는이가을를의로에]/.test(body)) continue; // "주제어는 …" 문장
      // 구분자로 끝난 줄, 또는 이어지는 짧은 조각은 다음 줄까지 본다
      let end = m.index + m[0].length;
      for (let n = 0; n < 2; n++) {
        const next = /^\n([^\n]{1,160})/.exec(text.slice(end));
        if (!next || !(/[,;·]\s*$/.test(body) || !body.trim())) break;
        body += "\n" + next[1]; end += next[0].length;
      }
      const sep = /;/.test(body) ? /;/ : /,/.test(body) ? /,/ : /[·ㆍ•/|]/;
      let at = bodyStart;
      const items = body.split(sep);
      if (items.length < 2 || items.length > 12) continue;
      for (const it of items) {
        const t = it.replace(/\s+/g, " ").trim().replace(/[.。]$/, "");
        const s = at + (it.length - it.trimStart().length);
        at += it.length + 1;
        if (t.length < 2 || t.length > 45 || /\d{4}|[:=<>@]|https?/.test(t) || t.split(" ").length > 6) continue;
        out.push({ raw: t, start: s, end: s + it.trim().length });
      }
    }
    return out;
  }

  function extractAuthorTerms(text, opts) {
    const src = String(text || "");
    const isCommonWord = opts && opts.isCommonWord;
    const out = [];
    const push = (ko, en, abbr, kind, start, end) => out.push({ ko: ko || "", en: en || "", abbr: abbr || "", kind, start, end });
    const paren = /\(([^()]{2,120}(?:\([^()]{1,40}\)[^()]{0,30})?)\)/g;
    let m;
    while ((m = paren.exec(src)) !== null) {
      const open = m.index, close = m.index + m[0].length, inner = m[1];
      const prev = src.slice(Math.max(0, open - 2), open).trimEnd().slice(-1);
      if (/^\s*[A-Za-z0-9‘“"'㐀-鿿이약일]/.test(inner) && (/[가-힣]/.test(prev) || /[’”'"]/.test(prev))) {
        const p = parseEnglishInner(inner, isCommonWord);
        if (!p) continue;
        const caps = p.abbr.replace(/[^A-Za-z0-9]/g, "").length;
        const n = p.en ? enWords(p.en).length : Math.min(4, caps);
        const k = koreanBefore(src, open, Math.max(1, n), p.en ? Math.max(3, n * 2.5) : Math.max(5, caps * 2.5), /\bof\b/i.test(p.en) || /QO?L/.test(p.abbr), p.en);
        if (!k) continue;
        // 영어가 더 긴데 꾸미는 말에서 멈췄으면 잘린 이름이다(인간과 컴퓨터의 | 상호작용).
        if (k.clipped && (p.en ? k.ko.split(" ").length < n && k.syllables < n * 1.4 : k.syllables < caps * 1.4)) continue;
        if (p.en && n >= 3 && /^[가-힣]{2,3}$/.test(k.ko) && !k.quoted) continue; // 꾸미는 말이 잘려 나간 것(소속 없는 신앙)
        const bare = k.ko.replace(/\s/g, "");
        if (p.en && isProperNoun(p.en, k.ko, isCommonWord)) continue;
        if (!p.en && ((bare.match(/[가-힣]/g) || []).length < caps || ORG_ABBR.has(p.abbr) || ORG_KO.test(bare) || /(?:군|집단|그룹|구|조|반|평균|학년|형|단계|문항|모형\d?|브랜드|패널|패널조사|패널데이터|지점|시점|차시|영역)$/.test(bare))) continue;
        if (p.en && /군$/.test(bare) && p.en.split(" ").some(isAbbr)) continue;
        if (p.abbr && ORG_ABBR.has(p.abbr) && ORG_KO.test(bare)) continue;
        push(k.ko, p.en, p.abbr, p.en && p.abbr ? "ko(en,abbr)" : p.en ? "ko(en)" : "ko(abbr)", k.start, close);
      } else if (/[A-Za-z0-9]/.test(prev)) {
        const before = src.slice(Math.max(0, open - 110), open).trimEnd();
        const run = /[A-Za-z][A-Za-z0-9'’\-/ \n]*$/.exec(before);
        if (!run) continue;
        const runStart = Math.max(0, open - 110) + run.index;
        const t = inner.replace(/\s+/g, " ").trim();
        const lead = run[0].replace(/\s+/g, " ").trim();
        const first = t.split(/\s*[,;:]\s*/)[0];
        if (isAbbr(t) || (isAbbr(first) && !/[가-힣\d]/.test(t.slice(first.length)))) { // long form (LF)
          const lf = longFormFor(isAbbr(t) ? t : first, run[0]);
          if (lf && !isProperNoun(lf.en, "", isCommonWord) && !ORG_ABBR.has(first)) push("", lf.en, isAbbr(t) ? t : first, "en(abbr)", runStart + lf.offset, close);
        } else if (isAbbr(lead.split(" ").pop()) && EN_PHRASE.test(t) && t.includes(" ") | t.includes("-")) { // LF (long form)
          const a = lead.split(" ").pop();
          const lf = longFormFor(a, t);
          if (lf && lf.en.length >= t.length - 4 && !isProperNoun(lf.en, "", isCommonWord) && !ORG_ABBR.has(a)) push("", lf.en, a, "abbr(en)", open - a.length - (src[open - 1] === " " ? 1 : 0), close);
        } else if (/[가-힣]/.test(t)) { // English(한국어)
          const parts = t.replace(/^(?:이하|즉|일명)\s*,?\s*/, "").split(/\s*[,;:]\s*/);
          const ko = parts[0];
          if (parts.length > 1 || !/^[가-힣A-Za-z0-9·\-\s]+$/.test(ko) || !/[가-힣]$/.test(ko)) continue;
          const kw = ko.split(" ");
          if (kw.length > 5 || ko.replace(/[^가-힣]/g, "").length < 2 || kw.some((w, i2) => isStop(w) && !/[가-힣]의$/.test(w)) || /^\d|\d{4}|(?:다|음|함|됨|임|기준|이상|이하|미만|참조|포함|제외|소재|예정|번역|역|저|편)$/.test(ko)) continue;
          const words = lead.split(" ");
          if (words.length > 6) continue;
          const last = words[words.length - 1];
          const en = words.length > 1 && isAbbr(last) && !longFormFor(last, lead) ? last : lead;
          if (isAbbr(en)) {
            if (ORG_ABBR.has(en) || STAT_SYMBOLS.has(en) || ORG_KO.test(ko.replace(/\s/g, "")) || /^[A-Z]\d*$/.test(en) || UNITS.has(en.toLowerCase())) continue;
            push(ko, "", en, "abbr(ko)", open - en.length, close);
          } else {
            if (en.length < 3 || isProperNoun(en, ko, isCommonWord) || isSpecies(en, isCommonWord) || en.split(/[ -]/).every((x) => UNITS.has(x.toLowerCase()) || LABELS.has(x.toLowerCase()))) continue;
            push(ko, en, "", "en(ko)", runStart, close);
          }
        }
      }
    }
    for (const it of keywordItems(src)) {
      const pm = /^([^()]+?)\s*\(([^()]+)\)$/.exec(it.raw);
      let ko = "", en = "", abbr = "";
      for (const part of pm ? [pm[1], pm[2]] : [it.raw]) {
        if (/[가-힣]/.test(part)) ko = ko || part.trim();
        else if (isAbbr(part.trim())) abbr = abbr || part.trim();
        else if (EN_PHRASE.test(part.trim())) en = en || part.trim();
      }
      if (!ko && !en && !abbr) continue;
      if ((ko && ORG_KO.test(ko.replace(/\s/g, ""))) || (en && !ko && ORG_EN.test(en) && enWords(en).every((w) => /^[A-Z]/.test(w))) || ORG_ABBR.has(abbr) || /(?:다|하는|되는)$/.test(ko)) continue;
      push(ko, en, abbr, "keyword", it.start, it.end);
    }
    return out;
  }

  // ---------- 사전에 없는 말 ----------
  const norm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").replace(/s$/, "");
  const known = new WeakMap(); // 용어 목록 → { names, words }
  function dictionaryOf(terms) {
    let d = known.get(terms);
    if (d) return d;
    d = { names: new Set(), words: new Map() };
    for (const t of terms) {
      // 괄호 속은 한국어 제목 뒤의 영문만 이름이다. "Valence (affect)"의 affect 는 뜻을 좁히는 말이다.
      for (const s of [t.title_ko, t.title_en, ...(t.match_titles || [])]) {
        if (!s) continue;
        for (const n of [s, s.replace(/\s*\([^)]*\)/g, ""), ...(s === t.title_ko ? [...s.matchAll(/\(([A-Za-z][^)]*)\)/g)].map((m) => m[1]) : [])]) if (norm(n).length > 1) d.names.add(norm(n));
      }
      for (const w of new Set((t.title_en || "").toLowerCase().match(/[a-z]{2,}/g) || [])) d.words.set(w, (d.words.get(w) || 0) + 1);
    }
    known.set(terms, d);
    return d;
  }
  const MISSING_MAX = 40;
  // 저작권 안내·절 제목·학위. 논문마다 나오지만 용어가 아니다.
  const PAPER_FORM = /저작권|학술지|^초록|^방법론|박사|석사|copyright|licen[sc]e|reader rights|self-archiving|abstract\b|methodology/i;
  // 글쓴이가 용어로 적었지만 사전(terms)에 없는 말. 글에 많이 나온 순서. [{ name, sub, start, end, count }]
  function missingTerms(text, terms) {
    const src = String(text || "");
    const d = dictionaryOf(terms);
    const lower = new Set(src.match(/\b[a-z]{2,}\b/g) || []);
    const seen = new Map();
    const out = [];
    for (const x of extractAuthorTerms(src, { isCommonWord: (w) => lower.has(w) || (d.words.get(w) || 0) > 1 })) {
      const keys = [x.ko, x.en].filter(Boolean).map(norm);
      if (!keys.length) keys.push(norm(x.abbr));
      if (keys.some((k) => d.names.has(k) || k.length < 2)) { keys.forEach((k) => seen.set(k, null)); continue; }
      if (keys.some((k) => seen.has(k))) { keys.forEach((k) => { if (!seen.has(k)) seen.set(k, null); }); continue; }
      const name = x.ko || x.en || x.abbr;
      if (PAPER_FORM.test([name, x.en, x.abbr].join(" ")) || /[a-z]\.[a-z]/i.test(x.en)) continue;
      // 두 음절 이하는 잘린 말(분석 ← mega-analysis)이거나 일상어(신호 signal)일 때가 많다.
      if (x.kind !== "keyword" && x.ko && x.ko.replace(/[^가-힣]/g, "").length <= 2 && (/[\s-]/.test(x.en) || (d.words.get(x.en.toLowerCase()) || 0) > 10 || /[은는한된]$/.test(x.ko))) continue;
      const re = new RegExp(name.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"), "gi");
      const item = { name, keyword: x.kind === "keyword", sub: [x.ko ? x.en : "", x.abbr].filter((s) => s && s !== name).join(", "), start: x.start, end: x.start + (x.ko && x.kind !== "keyword" && src.startsWith(x.ko, x.start) ? x.ko.length : x.end - x.start), count: (src.match(re) || []).length || 1 };
      keys.forEach((k) => seen.set(k, item));
      out.push(item);
    }
    // 한국어 주제어가 있으면 영어 주제어는 그 번역이다.
    const hasKo = out.some((i) => i.keyword && /[가-힣]/.test(i.name));
    return out.filter((i) => !(hasKo && i.keyword && !/[가-힣]/.test(i.name))).sort((a, b) => b.count - a.count || a.start - b.start).slice(0, MISSING_MAX);
  }

  // box 에 접힌 목록을 그린다. onGo(item) 를 주면 이름을 눌러 그 자리로 간다. onAsk(button) 는 추가 요청.
  function renderMissing(box, items, onGo, onAsk) {
    box.textContent = "";
    box.hidden = !items.length;
    if (!items.length) return;
    const add = (parent, tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; parent.appendChild(e); return e; };
    const det = add(box, "details", "rd-missing");
    add(det, "summary", "", "사전에 없는 말 (" + items.length + (items.length === MISSING_MAX ? "개 이상)" : "개)"));
    add(det, "p", "rd-term-hint", "이 글이 용어로 적었지만 사전에 없는 말이에요. 자동으로 찾아서 용어가 아닌 말도 섞일 수 있어요.");
    const ul = add(det, "ul", "rd-missing-list");
    for (const it of items) {
      const li = add(ul, "li");
      const nameBox = add(li, "div", "rd-missing-name");
      const nm = add(nameBox, onGo ? "button" : "span", onGo ? "rd-missing-go" : "", it.name);
      if (onGo) { nm.type = "button"; nm.title = "나온 자리로 가기"; nm.addEventListener("click", (e) => { e.stopPropagation(); onGo(it); }); }
      add(nameBox, "small", "", [it.sub, it.count > 1 ? it.count + "번" : ""].filter(Boolean).join(" · "));
      const ask = add(li, "button", "rd-missing-report", "추가 요청");
      ask.type = "button";
      ask.dataset.q = it.name.slice(0, 200);
      ask.setAttribute("aria-label", it.name + " 추가 요청");
      if (root.ReaderReport && root.ReaderReport.isSent("__missing__", ask.dataset.q)) { ask.disabled = true; ask.textContent = "요청했어요"; }
      ask.addEventListener("click", (e) => { e.stopPropagation(); onAsk(ask); });
    }
  }

  const api = { extractAuthorTerms, missingTerms, renderMissing };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ReaderAuthorTerms = api;
})(typeof window !== "undefined" ? window : globalThis);
