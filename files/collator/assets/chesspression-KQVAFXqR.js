import{n as e,t}from"./collate-BlWJdl-F.js";var n=e=>document.getElementById(e),r=`[Event "Chesspression demo"]
[Site "?"]
[Date "1908"]
[Round "7"]
[White "Emanuel Lasker"]
[Black "Siegbert Tarrasch"]
[Result "*"]
[Variant "Standard"]
[ECO "C12"]
[Opening "French Defense: McCutcheon Variation"]

1. e4 e6 2. d4 d5 3. Nc3 Nf6 4. Bg5 Bb4 5. Bd3 dxe4 6. Bxe4 c5 7. dxc5 Bxc3+
8. bxc3 Qa5 9. Bxf6 gxf6 10. Qd4 e5 11. Qe3 Qc7 12. Ne2 Nd7 *`,i=`{ Chesspression demo }

(@10.Qd4 {Simple 10. Ne2, 11. O-O might've been better})

(@11...Qc7 {+=} {This looks wasteful at first but}
    (=> 11... Na6 12. c6, Qc7 13. cxb7, Bxb7 14. Bxb7, Qxb7 15. Nf3 {+=} {White is a clear Pawn up. Doubled-isolated Passed Pawns.}))

(@12...Nd7
    (=> 12... Na6 13. O-O {+=} {knight heads for c5 #2})
    (=> 12... Nc6 13. O-O {+=} {presses on d4 #1}))`;function a(e,t,n){let r=document.createElement(e);return t&&(r.className=t),n!=null&&(r.textContent=n),r}function o(e){let t=n(`scDiag`),r=n(`scDiagSummary`);t.innerHTML=``,r.innerHTML=``;let i=e.filter(e=>e.level===`info`),o=e.filter(e=>e.level!==`info`);if(i.length&&r.append(a(`span`,`pill info`,`${i.length} info`)),o.length&&r.append(a(`span`,`pill warn`,`${o.length} warning${o.length===1?``:`s`}`)),!e.length)t.append(a(`span`,`empty`,`No diagnostics — clean collation.`));else for(let n of e){let e=a(`div`,`diag ${n.level===`info`?`info`:`warn`}`);if(e.append(a(`div`,`d-msg`,n.message)),n.level!==`info`&&(n.token||n.fen)){let t=a(`div`,`d-meta`);n.legal?.length&&t.append(a(`span`,`k`,`legal: `),document.createTextNode(n.legal.join(`  `)+`
`)),n.fen&&t.append(a(`span`,`k`,`fen: `),document.createTextNode(n.fen)),e.append(t)}t.append(e)}}var s=``;function c(){let r=n(`scBase`).value,i=n(`scNotes`).value,a=n(`scOut`),c=n(`scError`);if(c.hidden=!0,c.textContent=``,!r.trim())a.value=``,o([]),s=``;else try{let n=e(r,i);a.value=n.pgn,o(n.diagnostics),s=t(n.diagnostics)}catch(e){a.value=``,o([]),s=``,c.textContent=String(e?.message??e),c.hidden=!1}}async function l(e,t){try{await navigator.clipboard.writeText(e),t.hidden=!1,t.textContent=`Copied.`,setTimeout(()=>{t.hidden=!0},2e3)}catch(e){t.hidden=!1,t.textContent=`Copy failed: ${e?.message??e}`}}function u(){let e=n(`scBase`),t=n(`scNotes`);e.value||=r,t.value||=i;for(let e of[`scBase`,`scNotes`])n(e).addEventListener(`input`,c);n(`scCopyPgn`).addEventListener(`click`,()=>l(n(`scOut`).value,n(`scNote`))),n(`scCopyDiag`).addEventListener(`click`,()=>l(s,n(`scNote`))),n(`scReset`).addEventListener(`click`,()=>{e.value=r,t.value=i,c()});for(let e of document.querySelectorAll(`[data-copy]`))e.addEventListener(`click`,()=>{l(n(e.dataset.copy).textContent,n(`scNote`))});c()}document.readyState===`loading`?document.addEventListener(`DOMContentLoaded`,u):u();