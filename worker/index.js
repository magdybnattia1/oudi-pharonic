const ORIGIN = "https://magdybnattia1.github.io";

function cors(origin) {
  const allowed = origin === ORIGIN;
  return {
    "Access-Control-Allow-Origin": allowed ? ORIGIN : "null",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {
  status, headers: {"Content-Type":"application/json; charset=utf-8", ...headers}
});
async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
async function tokenValid(request, env) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i,"");
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  let data;
  try { data = JSON.parse(atob(payload.replace(/-/g,"+").replace(/_/g,"/"))); } catch { return false; }
  if (!data.exp || data.exp < Date.now()) return false;
  return (await sign(payload, env.SESSION_SECRET)) === signature;
}
async function readProducts(env) {
  const raw = await env.PRODUCTS.get("catalog");
  if (raw) { try { const saved=JSON.parse(raw); const demoNames=["تمثال فرعوني ديكوري","قناع ملكي ذهبي","مجسم هرم","لوحة بردي فنية","تمثال أبو الهول","صندوق هدايا فرعوني"]; return Array.isArray(saved)?saved.filter(p=>!demoNames.includes(p.n)):[]; } catch {} }
  return [];

}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin);
    const url = new URL(request.url);
    const mediaParts = url.pathname.startsWith("/media/") ? url.pathname.slice(7).split("/") : []; const mediaId = Number(mediaParts[0]); const mediaIndex = mediaParts.length>1 ? Number(mediaParts[1]) : 0;
    if (request.method === "GET" && Number.isSafeInteger(mediaId) && mediaId > 0) {
      const product = (await readProducts(env)).find(p => Number(p.id) === mediaId);
      const gallery = product && Array.isArray(product.images) && product.images.length ? product.images : (product && product.image ? [product.image] : []); const selectedImage = gallery[Number.isSafeInteger(mediaIndex) && mediaIndex>=0 ? mediaIndex : 0];
      if (!product || !selectedImage) return new Response("الصورة غير موجودة", {status:404});
      const source = String(selectedImage);
      const dataMatch = source.match(/^data:(image[^;]+);base64,([A-Za-z0-9+/=]+)$/);
      if (dataMatch) {
        const binary = atob(dataMatch[2]);
        const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
        return new Response(bytes, {headers:{"Content-Type":dataMatch[1],"Cache-Control":"public, max-age=86400","X-Content-Type-Options":"nosniff"}});
      }
      if (source.startsWith("https://") || source.startsWith("http://")) return Response.redirect(source,302);
      return new Response("صيغة الصورة غير مدعومة", {status:415});
    }
        const shareId = url.pathname.startsWith("/p/") ? Number(url.pathname.slice(3)) : NaN;
    if (request.method === "GET" && Number.isSafeInteger(shareId) && shareId > 0) {
      const id = shareId;
      const product = (await readProducts(env)).find(p => Number(p.id) === id);
      if (!product) return new Response("المنتج غير موجود", {status:404});
      const esc = value => String(value ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
      const title = esc(product.n + " | OUDI PHARONIC");
      const showPrices = (await env.PRODUCTS.get("show_prices")) !== "false";
      const description = esc((product.d || "ديكور مستوحى من الحضارة المصرية القديمة") + (showPrices ? " — السعر: " + Number(product.p).toLocaleString("en-US") + " EGP" : ""));
      const destination = "https://magdybnattia1.github.io/oudi-pharonic/?product=" + id + "#product-" + id;
      const rawImage = String(product.image || "");
      const imageUrl = rawImage.startsWith("data:image/") ? "https://oudi-pharonic.mangalefi.workers.dev/media/"+id : ((rawImage.startsWith("https://") || rawImage.startsWith("http://")) ? rawImage : "https://magdybnattia1.github.io/oudi-pharonic/icon.svg");
      const page = "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'><meta property='og:image' content='"+esc(imageUrl)+"'><meta property='og:image:secure_url' content='"+esc(imageUrl)+"'><meta property='og:image:alt' content='"+title+"'><meta name='twitter:card' content='summary_large_image'><meta name='twitter:image' content='"+esc(imageUrl)+"'><title>"+title+"</title><meta name='description' content='"+description+"'><meta property='og:type' content='product'><meta property='og:title' content='"+title+"'><meta property='og:description' content='"+description+"'><meta property='og:url' content='https://oudi-pharonic.mangalefi.workers.dev/p/"+id+"'><script>location.replace("+JSON.stringify(destination)+")</script></head><body><a href='"+destination+"'>افتح المنتج</a></body></html>";
      return new Response(page,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"public, max-age=60"}});
    }
    if (request.method === "OPTIONS") return new Response(null, {status:204,headers});
    if (origin !== ORIGIN) return json({error:"Origin not allowed"},403,headers);
    if (url.pathname === "/api/login" && request.method === "POST") {
      let body; try { body = await request.json(); } catch { return json({error:"Invalid request"},400,headers); }
      if (typeof body.password !== "string" || body.password !== env.ADMIN_PASSWORD) return json({error:"كلمة المرور غير صحيحة"},401,headers);
      const payload = btoa(JSON.stringify({exp:Date.now()+8*60*60*1000,role:"admin"})).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
      return json({token:payload+"."+await sign(payload,env.SESSION_SECRET)},200,headers);
    }
    if (url.pathname === "/api/visitors" && request.method === "GET") {
      let count = 0, cursor;
      do {
        const page = await env.PRODUCTS.list({prefix:"visitor:", cursor, limit:1000});
        count += page.keys.length;
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return json({count},200,headers);
    }
    if (url.pathname === "/api/visitors" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { return json({error:"Invalid visitor"},400,headers); }
      const id = String(body.id || "");
      if (!/^[a-zA-Z0-9_-]{16,80}$/.test(id)) return json({error:"Invalid visitor"},400,headers);
      const key = "visitor:" + id;
      if (!(await env.PRODUCTS.get(key))) await env.PRODUCTS.put(key,"1");
      let count = 0, cursor;
      do {
        const page = await env.PRODUCTS.list({prefix:"visitor:", cursor, limit:1000});
        count += page.keys.length;
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      return json({count},200,headers);
    }
    if (url.pathname === "/api/settings" && request.method === "GET") return json({showPrices:(await env.PRODUCTS.get("show_prices")) !== "false"},200,{...headers,"Cache-Control":"public, max-age=15, stale-while-revalidate=45"});
    if (url.pathname === "/api/settings" && request.method === "POST") {
      if (!(await tokenValid(request,env))) return json({error:"غير مصرح"},401,headers);
      let body; try { body=await request.json(); } catch { return json({error:"بيانات غير صحيحة"},400,headers); }
      if (typeof body.showPrices !== "boolean") return json({error:"إعداد غير صحيح"},400,headers);
      await env.PRODUCTS.put("show_prices",String(body.showPrices));
      return json({showPrices:body.showPrices},200,headers);
    }

    if (url.pathname === "/api/orders" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch { return json({error:"بيانات الطلب غير صحيحة"},400,headers); }
      const name=String(body.name||"").trim(), phone=String(body.phone||"").trim(), address=String(body.address||"").trim(), notes=String(body.notes||"").trim();
      if(name.length<2||name.length>100||phone.length<7||phone.length>25||address.length<5||address.length>500||notes.length>500) return json({error:"راجع الاسم ورقم الهاتف والعنوان"},400,headers);
      if(!Array.isArray(body.items)||body.items.length<1||body.items.length>30) return json({error:"السلة فارغة أو تحتوي على عدد غير صالح من المنتجات"},400,headers);
      const catalog=await readProducts(env), lines=[];
      for(const entry of body.items){
        const id=Number(entry.id), qty=Number(entry.qty), product=catalog.find(p=>Number(p.id)===id);
        if(!product||!Number.isSafeInteger(qty)||qty<1||qty>50) return json({error:"يوجد منتج غير متاح أو كمية غير صحيحة"},400,headers);
        lines.push({id:product.id,name:String(product.n).slice(0,150),image:String(product.image||""),description:String(product.d||"").slice(0,500),price:Number(product.p),qty,subtotal:Number(product.p)*qty});
      }
      const total=lines.reduce((sum,line)=>sum+line.subtotal,0);
      if(!Number.isFinite(total)||total<=0) return json({error:"إجمالي الطلب غير صالح"},400,headers);
      const id=crypto.randomUUID();
      const order={id,createdAt:new Date().toISOString(),name,phone,address,notes,items:lines,total,status:"جديد",viewed:false};
      await env.PRODUCTS.put("order:"+id,JSON.stringify(order));
      return json({ok:true,orderId:id,total},201,headers);
    }
    if (url.pathname === "/api/orders" && request.method === "GET") {
      if (!(await tokenValid(request,env))) return json({error:"غير مصرح"},401,headers);
      let cursor, orders=[];
      do {
        const page=await env.PRODUCTS.list({prefix:"order:",cursor,limit:1000});
        for(const key of page.keys){const raw=await env.PRODUCTS.get(key.name);if(raw){try{orders.push(JSON.parse(raw))}catch{}}}
        cursor=page.list_complete?undefined:page.cursor;
      } while(cursor);
      orders.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
      return json(orders,200,headers);
    }
    if (url.pathname.startsWith("/api/orders/") && request.method === "PATCH") {
      if (!(await tokenValid(request,env))) return json({error:"غير مصرح"},401,headers);
      const id=url.pathname.slice("/api/orders/".length);
      if(!/^[0-9a-f-]{36}$/i.test(id)) return json({error:"رقم الطلب غير صحيح"},400,headers);
      let body;try{body=await request.json()}catch{return json({error:"بيانات غير صحيحة"},400,headers)}
      const key="order:"+id,raw=await env.PRODUCTS.get(key);
      if(!raw)return json({error:"الطلب غير موجود"},404,headers);
      const order=JSON.parse(raw);
      if(body.viewed===true){order.viewed=true;order.viewedAt=new Date().toISOString();}
      else{
        const allowed=["جديد","تم التأكيد","قيد التجهيز","خرج للتوصيل","مكتمل","ملغي"];
        if(!allowed.includes(body.status)) return json({error:"حالة الطلب غير صحيحة"},400,headers);
        order.status=body.status;
      }
      order.updatedAt=new Date().toISOString();
      await env.PRODUCTS.put(key,JSON.stringify(order));
      return json(order,200,headers);
    }
    if (url.pathname.startsWith("/api/orders/") && request.method === "DELETE") {
      if (!(await tokenValid(request,env))) return json({error:"غير مصرح"},401,headers);
      const id=url.pathname.slice("/api/orders/".length);
      if(!/^[0-9a-f-]{36}$/i.test(id)) return json({error:"رقم الطلب غير صحيح"},400,headers);
      const key="order:"+id;
      if(!(await env.PRODUCTS.get(key))) return json({error:"الطلب غير موجود"},404,headers);
      await env.PRODUCTS.delete(key);
      return json({ok:true},200,headers);
    }
    if (url.pathname === "/api/products" && request.method === "GET") return json(await readProducts(env),200,{...headers,"Cache-Control":"public, max-age=15, stale-while-revalidate=45"});
    if (url.pathname.startsWith("/api/products")) {
      if (!(await tokenValid(request,env))) return json({error:"غير مصرح"},401,headers);
      let products = await readProducts(env);
      if (request.method === "POST") {
        let p; try { p=await request.json(); } catch { return json({error:"بيانات غير صحيحة"},400,headers); }
        if (!p.n || !Number.isFinite(Number(p.p)) || Number(p.p)<0) return json({error:"أدخل اسم المنتج والسعر بشكل صحيح"},400,headers);
        const images=Array.isArray(p.images)?p.images.filter(x=>typeof x==="string").slice(0,5):(p.image?[p.image]:[]); p={...p,id:Date.now(),p:Number(p.p),e:p.e||"𓂀",d:p.d||"",images,image:images[0]||p.image||""};
        products.unshift(p); await env.PRODUCTS.put("catalog",JSON.stringify(products)); return json(p,201,headers);
      }
      const id = Number(url.pathname.split("/").pop());
      const index = products.findIndex(p=>p.id===id);
      if (request.method === "PUT") {
        if(index<0) return json({error:"المنتج غير موجود"},404,headers);
        let p; try { p=await request.json(); } catch { return json({error:"بيانات غير صحيحة"},400,headers); }
        if (!p.n || !Number.isFinite(Number(p.p)) || Number(p.p)<0) return json({error:"أدخل اسم المنتج والسعر بشكل صحيح"},400,headers);
        const images=Array.isArray(p.images)?p.images.filter(x=>typeof x==="string").slice(0,5):(p.image?[p.image]:(products[index].images||[])); products[index]={...products[index],...p,id,p:Number(p.p),images,image:images[0]||p.image||products[index].image||""}; await env.PRODUCTS.put("catalog",JSON.stringify(products)); return json(products[index],200,headers);
      }
      if (request.method === "DELETE") {
        if(index<0) return json({error:"المنتج غير موجود"},404,headers);
        products.splice(index,1); await env.PRODUCTS.put("catalog",JSON.stringify(products)); return json({ok:true},200,headers);
      }
    }
    return json({error:"Not found"},404,headers);
  }
};