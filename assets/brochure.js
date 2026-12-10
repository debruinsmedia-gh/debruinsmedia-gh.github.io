/* Brochure en folder (DBM Suite): de knop bovenaan opent het afdrukvenster; kies daar 'Opslaan als PDF'.
   (4.12) Is er ook een PDF van deze brochure (DBM Suite maakt die met Edge of Chrome), dan staat er 'Download de PDF', en de
   knop 'Brochure downloaden' op je site (?pdf=1) opent meteen de PDF; anders het afdrukvenster. */
(function () {
  var knop = document.querySelector("[data-afdrukken]"), link = document.querySelector("[data-pdf]");
  if (knop) knop.addEventListener("click", function () { window.print(); });
  if (!/[?&]pdf=1(&|$)/.test(location.search)) return;
  if (link && link.getAttribute("href")) location.replace(link.href);
  else setTimeout(function () { window.print(); }, 600);
})();
