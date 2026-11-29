export default { fetch(request,{ASSETS}) { if (new URL(request.url).pathname === "/api/health") return Response.json({ok:true,game:"drift-liner"}); return ASSETS.fetch(request); } };
