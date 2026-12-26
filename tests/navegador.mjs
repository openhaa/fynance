// Site local, Supabase falso em memória e navegador, usados pelos testes de tela.
import { createRequire } from 'node:module'; import http from 'node:http'; import { readFile, writeFile, mkdtemp } from 'node:fs/promises'; import { join } from 'node:path'; import { tmpdir } from 'node:os'; 
const { chromium } = createRequire(import.meta.url)('playwright');
const tipos = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', woff2: 'font/woff2', png: 'image/png', wasm: 'application/wasm', webmanifest: 'application/json' };
export const srv = http.createServer(async (q, r) => { try { const p = new URL(q.url, 'http://x').pathname; const f = p === '/' ? '/index.html' : p; const b = await readFile(new URL('..' + f, import.meta.url)); r.writeHead(200, { 'content-type': tipos[f.split('.').pop()] || 'text/plain' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const url = `http://localhost:${srv.address().port}/`;
// Dryver falso: outro banco, com login próprio.
const dryverFalso = `function dryverFalso(){ let dentro=!!localStorage.getItem('dryver-falso');
 const D={painel_dados:[{colecao:'arquivo',id:'corridas_arquivo#0',dados:{rows:[{id:'a',app:'Uber',tipo:'UberX',km:3.1,data:'2026-01-01',inicio:'09:58',recebido:7.16}]}}],corridas:[],abastecimentos:[],despesas:[{id:'e',fonte:'site',data:'2026-01-02',tipo:'Estacionamento',descricao:'Bolsão',valor:10,tags:['Estacionamento','Evento']}]};
 const q=(t)=>{const o={select:()=>o,eq:()=>o,order:()=>o,range:()=>o,then:(res)=>res({data:dentro?D[t]:[],error:null})};return o};
 return {from:q,auth:{getSession:async()=>({data:{session:dentro?{}:null},error:null}),signOut:async()=>{dentro=false;localStorage.removeItem('dryver-falso');return {error:null}},signInWithPassword:async({password})=>password==='dryver'?(dentro=true,localStorage.setItem('dryver-falso','1'),{data:{},error:null}):{data:null,error:{message:'Invalid login credentials'}}}}}`;
const falso = (papel, novo) => `${dryverFalso}
window.supabase={createClient(url){ if(url.includes('kjigtzybkiuretdvjzfr'))return dryverFalso();
 const u={id:'u1',email:'pessoa@exemplo.com',user_metadata:${novo ? '{}' : "{fynance:{modo:'completo',semGuia:true,extras:[],vistos:[],em:1}}"}}; let logado=false, n=0; const c='c1';
 const hoje=new Date(), d=(x)=>{const y=new Date(hoje.getFullYear(),hoje.getMonth(),x);return y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-'+String(x).padStart(2,'0')};
 const T={controles:[{id:c,nome:'Casa'}],membros:[{controle_id:c,user_id:'u1',email:u.email,papel:'${papel}'},{controle_id:c,user_id:'u2',email:'outra@exemplo.com',papel:'${papel === 'dono' ? 'lancador' : 'dono'}'}],
 gastos:[{id:'g1',controle_id:c,data:d(1),local:'Mercado',descricao:'Arroz <b>5kg</b>',quantidade:2,medida:'UN',valor_unitario:10,desconto_total:0,valor_total:20,tipo_custo:'Variável',categoria:'Alimentação',subcategoria:'Básico'},{id:'g2',controle_id:c,data:d(1),local:'Padaria',descricao:'Pão',quantidade:1,medida:'UN',valor_unitario:8,desconto_total:0,valor_total:8,tipo_custo:'Variável',categoria:'Alimentação'}],
 ganhos:[{id:'h1',controle_id:c,data:d(1),local:'Empresa',descricao:'Salário',categoria:'Salário',tipo_ganho:'Fixo',valor:100}],
 transacoes:[{id:'t1',controle_id:c,origem:'fatura',data:d(1),descricao:'PADARIA',valor:8,tipo:'gasto',conferir:true}]};
 if(${Boolean(novo)}){T.controles=[];T.membros=[];T.gastos=[];T.ganhos=[];T.transacoes=[]} T.orcamentos=[]; T.metas=[]; T.bens=[]; T.saldos=[]; T.regras_categoria=[]; T.recorrentes_ocultos=[]; T.ligacoes_banco=[]; T.empresas=[]; T.pagamentos=[]; T.dividas=[]; T.negociacoes=[]; T.canais=${Boolean(novo)}?[]:[{controle_id:c,credor:'BANCO EXEMPLO',link:'https://negocie.exemplo.com/acordo',orientacao:'Entre com o CPF e veja as ofertas.',conferido_em:'2026-01-02'}]; T.repasses=[]; window.SUG=[]; T.contas=${Boolean(novo)}?[]:[{controle_id:c,pessoa:'Bia',instituicao:'Itaú'},{controle_id:c,pessoa:'Caio',instituicao:'Nubank'}]; window.T=T; window.R=[];
 const mov=()=>[...T.gastos.map(g=>({...g,natureza:'gasto',valor:g.valor_total,detalhado:true,conferir:false})),...T.ganhos.map(g=>({...g,natureza:'ganho',detalhado:true})),...T.transacoes.filter(t=>t.tipo!=='ignorar'&&![...T.gastos,...T.ganhos].some(g=>g.transacao_id===t.id)).map(t=>({...t,natureza:t.tipo,local:t.descricao,categoria:'Sem detalhe',detalhado:false}))];
 const q=(t)=>{let f=[],op=null,v=null,r=null;const o={select(){return o},order(){return o},limit(){return o},eq(a,b){f.push(x=>x[a]===b);return o},in(a,b){f.push(x=>b.includes(x[a]));return o},gte(a,b){f.push(x=>x[a]>=b);return o},lte(a,b){f.push(x=>x[a]<=b);return o},range(a,b){r=[a,b];return o},
  insert(x){op='i';v=x;return o},update(x){op='u';v=x;return o},delete(){op='d';return o},upsert(x){op='i';v=x;return o},
  then(res){let b=t==='movimentos'?mov():T[t]; if(op==='i'){const l=[].concat(v).map(x=>({id:'n'+(++n),...x,valor_total:x.valor_total??(x.quantidade*x.valor_unitario-(x.desconto_total||0))}));T[t].push(...l);return res({data:l,error:null})}
   let s=b.filter(x=>f.every(g=>g(x))); if(op==='u')s.forEach(x=>Object.assign(x,v)); if(op==='d')T[t]=b.filter(x=>!s.includes(x)); if(r)s=s.slice(r[0],r[1]+1); res({data:s,error:null})}};return o};
 const it=(texto,nome,quantidade,medida,valor_unitario,valor,desconto=0)=>({texto,nome,quantidade,medida,valor_unitario,valor,desconto,categoria:'Mercearia',subcategoria:null});
 const NOTA={tipo:'compra',local:'Mercado',cnpj:null,data:d(2),vencimento:null,total:31.03,desconto_geral:0,pagamento:'Crédito',parcelas:null,pago:true,chave:null,alerta:null,itens:[it('ARROZ 5KG <i>','Arroz <b>5kg</b>',1,'UN',24.9,24.9,1.9),it('QJO MUSS KG','Queijo Mussarela',0.206,'KG',39,8.03)]};
 window.LER=[()=>({documentos:[NOTA,{...NOTA,tipo:'orcamento',local:'Elétrica',total:12,itens:[it('FIO','Fio',2,'METROS',6,12)]}]}),()=>({erro:'Muitas leituras seguidas.'}),()=>({documentos:[{...NOTA,local:'Padaria',parcelas:2,total:9,itens:[it('PAO','Pão',1,'UN',10,10)]}]})];
 const functions={invoke:async(nome,{body})=>{R.push([nome,body]);if(nome==='criar-conta')return {data:{ok:true},error:null};await new Promise(r=>setTimeout(r,window.ESPERA||0));const x=LER.shift()();return x.erro?{data:null,error:{message:'non-2xx',context:{json:async()=>x}}}:{data:x,error:null}}};
 return {from:q,functions,rpc:async(nome,a)=>{if(nome==='gravar_coleta'){R.push([nome,a]);const l=T.ligacoes_banco.find(x=>x.id===a.ligacao);l.tentado_em=new Date().toISOString();l.erro=a.dados.erro||null;if(a.dados.erro)return {data:0,error:null};l.coletado_em=l.tentado_em;l.saldo=a.dados.saldo;l.limite_livre=a.dados.limite_livre;const x=a.dados.origens.flatMap(o=>o.linhas.map(t=>({id:t.id_externo,controle_id:c,origem:o.origem,...t})));T.transacoes.push(...x);return {data:x.length,error:null}} if(nome==='sugerir_repasses')return {data:'${papel}'==='dono'?SUG.filter(x=>!T.repasses.some(y=>y.compra_id===x.compra_id)):[],error:null}; R.push([nome,a]); if(nome==='criar_controle'){T.controles.push({id:c,nome:a.nome});T.membros.push({controle_id:c,user_id:'u1',email:u.email,papel:'dono'});return {data:c,error:null}} if(nome==='decidir_repasse'){T.repasses=a.aceita===null?[]:[{controle_id:c,transferencia_id:a.transferencia,compra_id:a.compra,pessoa:'Bia',aceito:a.aceita}];T.transacoes.find(x=>x.id==='t8').tipo=a.aceita?'ignorar':'ganho';return {data:null,error:null}} if(nome==='coletar_dryver'){await new Promise(r=>setTimeout(r,window.ESPERA||0)); if(window.FALHA)return {data:null,error:{message:window.FALHA}}; const antes=T.ganhos.length+T.gastos.length, em=new Date().toISOString(); for(const [t,k] of [['ganhos','valor'],['gastos','valor_total']])for(const l of a.dados[t])if(!T[t].some(x=>x.id_externo===l.id_externo))T[t].push({id:'d'+l.id_externo,controle_id:c,fonte:'dryver',criado_em:em,...l,[k]:l.valor??l.quantidade*l.valor_unitario}); const novo=T.ganhos.length+T.gastos.length>antes; return {data:{ganhos:novo?1:0,gastos:novo?1:0,atualizados:0,removidos:0},error:null}} if(nome==='dividir'){for(const g of T.gastos)if(a.itens.includes(g.id)){T.pagamentos=T.pagamentos.filter(p=>p.compra!==g.compra);Object.assign(g,{compra:a.partes.length?'k'+R.length:null,pagador:null,instituicao:null,transacao_id:null})} const k='k'+R.length;T.pagamentos.push(...a.partes.map((p,i)=>({id:k+i,controle_id:c,compra:k,...p})))} return {data:nome==='iniciar'?{pode_criar:true,gestor:${papel === 'dono'}}:nome==='criar_convite'?'a'.repeat(64):nome==='cruzar'?0:null,error:null}},
 auth:{getSession:async()=>({data:{session:logado?{user:u}:null}}),signInWithPassword:async({password})=>(password==='certa'||password==='senha-bem-longa')?(logado=true,{data:{},error:null}):{data:null,error:{message:'Invalid login credentials'}},signOut:async()=>({}),updateUser:async({data})=>{Object.assign(u.user_metadata,data);return {data:{},error:null}},onAuthStateChange(){}}}}};`;
// Câmera falsa: um vídeo parado com o QR Code de uma nota inventada.
export const { montarChave } = await import('./codigos.mjs'); const qrcode = createRequire(import.meta.url)('../vendor/qrcode.js');
export const chaveQR = montarChave('3526121122233300018165001000000123112345678'), textoQR = `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${chaveQR}|3|1`, video = join(await mkdtemp(join(tmpdir(), 'camera-')), 'qr.y4m');
{ const q = qrcode(0, 'M'); q.addData(textoQR); q.make(); const L = 640, A = 480, n = q.getModuleCount(), y = Buffer.alloc(L * A, 235); for (let l = 0; l < n * 6; l++) for (let k = 0; k < n * 6; k++) if (q.isDark(Math.floor(l / 6), Math.floor(k / 6))) y[(120 + l) * L + 200 + k] = 16;
  const quadro = Buffer.concat([Buffer.from('FRAME\n'), y, Buffer.alloc(L * A / 2, 128)]); await writeFile(video, Buffer.concat([Buffer.from(`YUV4MPEG2 W${L} H${A} F10:1 Ip A1:1 C420jpeg\n`), quadro, quadro])); }
export const nav = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`] }); export const pasta = process.argv[2];
export async function abrir(papel, w, novo = false) {
  const pg = await nav.newPage({ viewport: { width: w, height: 800 } }); const erros = [];
  pg.on('pageerror', (e) => erros.push(e.message)); pg.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  await pg.route('**/vendor/supabase.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: falso(papel, novo) }));
  await pg.route('https://brasilapi.com.br/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ razao_social: 'DETRAN EXEMPLO S/A', nome_fantasia: 'DETRAN' }) }));
  if (novo) { await pg.goto(`${url}#convite=${'a'.repeat(64)}`); await pg.getByText('Você recebeu um convite').waitFor(); return [pg, erros]; }
  await pg.goto(url); await pg.getByLabel('E-mail').fill('pessoa@exemplo.com');
  await pg.getByLabel('Senha', { exact: true }).fill('errada'); await pg.getByRole('button', { name: 'Entrar' }).click(); await pg.getByText('E-mail ou senha incorretos.').waitFor();
  await pg.getByLabel('Senha', { exact: true }).fill('certa'); await pg.getByRole('button', { name: 'Entrar' }).click(); await pg.getByRole('button', { name: 'Resumo' }).waitFor();
  return [pg, erros];
}
// No celular, as abas menos usadas ficam em "Mais".
export const aba = async (pg, n) => {
  const nav = pg.getByRole('navigation'), direto = nav.getByRole('button', { name: n });
  if (await direto.count()) return direto.click();
  await nav.getByRole('button', { name: 'Mais' }).click(); await pg.locator('.mais-opcoes').getByRole('button', { name: n }).click();
};
// Campo de tags: digita cada uma e aperta Enter. As que já estão lá saem antes com "limpar".
export async function tags(raiz, nomes, limpar = false) {
  const campo = raiz.getByLabel('Tags', { exact: true });
  if (limpar) for (const b = raiz.getByRole('button', { name: /^Tirar a tag / }); await b.count();) await b.first().click();
  for (const n of nomes) { await campo.fill(n); await campo.press('Enter'); }
}
export const tagsNa = (raiz) => raiz.locator('.campo-tags .chips li').evaluateAll((ls) => ls.map((l) => l.firstElementChild.textContent));
