// 1.102.0: the page of a published API (Aftertime). The link carries the token of the publication (?p=…); the API of
// Aftertime gives the snapshot of the specification without a login. Calls («Try it out») go straight from the browser
// to the server of the API with the reader's own key («Authorize») - Aftertime keys and its proxy are never used here.
(function () {
  var token = new URLSearchParams(location.search).get("p") || "";
  var where = document.getElementById("where");
  function fail(text) {
    where.textContent = "";
    var box = document.createElement("div");
    box.className = "problem";
    box.textContent = text;
    document.getElementById("ui").appendChild(box);
  }
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) { fail("Посилання на опубліковане API неповне або пошкоджене."); return; }
  fetch("../api/v1/public/apis/" + encodeURIComponent(token), { credentials: "omit" })
    .then(function (response) {
      if (response.status === 404) throw new Error("Публікації немає або її знято. Попросіть нове посилання в адміністратора.");
      if (!response.ok) throw new Error("Aftertime відповів " + response.status + ".");
      return response.json();
    })
    .then(function (data) {
      document.title = (data.title || "API") + " · Aftertime";
      where.textContent = (data.title || "API") + " · блок «" + (data.block || "") + "» контуру " + (data.contour || "")
        + " · опубліковано " + String(data.published_at || "").replace("T", " ").slice(0, 16) + " UTC";
      window.ui = SwaggerUIBundle({
        spec: data.spec,
        dom_id: "#ui",
        deepLinking: true,
        docExpansion: "list",
        defaultModelsExpandDepth: 0,
        displayRequestDuration: true,
        persistAuthorization: false,
        // the reader's own key goes only to the server of the API; nothing is sent to Aftertime
        requestInterceptor: function (request) { request.credentials = "omit"; return request; }
      });
    })
    .catch(function (error) { fail(error.message || String(error)); });
})();
