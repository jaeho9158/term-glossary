// 후원 안내: 용어 페이지의 "관련 용어" 바로 위에 작은 상자를 하나 넣는다.
// SUPPORT_URL 이 비어 있으면 아무것도 그리지 않는다(링크를 받기 전까지 꺼 둔다).
(function () {
  var SUPPORT_URL = "https://open.kakao.com/o/szeMAGWi";
  if (!SUPPORT_URL) return;
  var main = document.querySelector("main");
  if (!main) return;
  var box = document.createElement("aside");
  box.className = "support-box";
  box.innerHTML =
    '<p>논문용어사전은 지니어스 클럽이 출처를 확인하며 만들고 고치고 있어요. 설명이 도움이 됐다면 후원으로 응원해 주세요. 틀린 내용 제보도 같은 곳으로 받아요.</p>' +
    '<a class="support-btn" target="_blank" rel="noopener">카카오톡으로 후원·제보하기</a>';
  var a = box.querySelector("a");
  a.href = SUPPORT_URL;
  a.addEventListener("click", function () {
    try { if (window.gtag) gtag("event", "support_click", { page: location.pathname }); } catch (e) {}
  });
  var h2s = main.querySelectorAll("h2");
  var rel = null;
  for (var i = 0; i < h2s.length; i++) if (h2s[i].textContent.trim() === "관련 용어") rel = h2s[i];
  main.insertBefore(box, rel || null);
})();

// GLIA 질문 안내: 용어 풀이(terms/) 페이지에서만 "참고 문헌" 바로 위에 작은 상자를 넣는다.
// 참고 문헌이 없으면 "관련 용어" 위, 그것도 없으면 본문 끝에 붙는다.
// 질문하기는 자문위원을 고른 뒤 로그인해야 열리므로 자문위원 목록으로 보낸다.
(function () {
  var GLIA_URL = "https://genius-club.org/glia/advisors";
  if (location.pathname.indexOf("/terms/") === -1) return;
  var main = document.querySelector("main");
  if (!main) return;
  var h1 = main.querySelector("h1");
  // "한글 이름 (English Name)" 에서 앞쪽 이름만 쓴다.
  var term = h1 ? h1.textContent.replace(/\s*\([^)]*\)\s*$/, "").trim() : "";
  var box = document.createElement("aside");
  box.className = "glia-box";
  var p = document.createElement("p");
  p.textContent =
    (term ? "‘" + term + "’ 때문에 연구가 막혔다면" : "이 용어 때문에 연구가 막혔다면") +
    " 지니어스 클럽의 연구 자문 네트워크 GLIA에서 자문위원에게 직접 물어보세요. 질문은 무료이고, 회원 가입 후 할 수 있어요.";
  var a = document.createElement("a");
  a.className = "glia-btn";
  a.href = GLIA_URL;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = "GLIA에 질문하기";
  a.addEventListener("click", function () {
    try { if (window.gtag) gtag("event", "glia_click", { page: location.pathname, term: term }); } catch (e) {}
  });
  box.appendChild(p);
  box.appendChild(a);
  var h2s = main.querySelectorAll("h2");
  var refs = null, rel = null;
  for (var i = 0; i < h2s.length; i++) {
    var t = h2s[i].textContent.trim();
    if (t === "참고 문헌" && !refs) refs = h2s[i];
    if (t === "관련 용어") rel = h2s[i];
  }
  var anchor = refs || rel;
  if (anchor) anchor.parentNode.insertBefore(box, anchor);
  else main.appendChild(box);
})();
