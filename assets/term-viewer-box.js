// 용어 쪽의 "읽는 논문에서 용어 찾기" 상자: 붙여넣은 글을 같은 탭에 잠깐 두고 논문 뷰어로 넘어간다(assets/reader/paste.js 가 받는다).
(function () {
  var box = document.querySelector(".vb-box");
  if (!box) return;
  var text = box.querySelector("textarea");
  box.querySelector("button").addEventListener("click", function () {
    if (!text.value.trim()) { text.focus(); return; }
    try { sessionStorage.setItem("viewerPasteIn", text.value); } catch (err) { /* 못 남기면 빈 뷰어가 열린다 */ }
    location.href = "../viewer.html#rd-paste";
  });
})();
