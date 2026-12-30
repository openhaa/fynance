// Cópia diária do banco do Fynance para o Google Drive. Roda na conta Google de quem instalar (script.google.com).
// O arquivo chega trancado com a COPIA_SENHA, que fica só no Supabase e com você: este script não a conhece.
const ENDERECO = 'https://elqwkdzgbzudvwilvmsz.supabase.co/functions/v1/copiar-banco';
const PASTA = 'Cópias do Fynance';
const DIAS = 30; // depois disso fica só a primeira cópia de cada mês

// 1. Rode uma vez: cria a pasta, a chave e o horário diário (entre 4h e 5h).
function preparar() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('pasta')) p.setProperty('pasta', DriveApp.createFolder(PASTA).getId());
  if (!p.getProperty('chave')) p.setProperty('chave', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('copiar').timeBased().everyDays(1).atHour(4).inTimezone('America/Sao_Paulo').create();
  console.log('Pronto. No Supabase, crie o segredo COPIA_CHAVE com este valor:\n' + p.getProperty('chave'));
}

// 2. Rode para testar. Depois roda sozinha todo dia; se falhar, o Google avisa por e-mail.
function copiar() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('chave')) throw new Error('Rode a função preparar primeiro.');
  const r = UrlFetchApp.fetch(ENDERECO, { method: 'post', headers: { 'x-copia-chave': p.getProperty('chave') }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('A cópia falhou: ' + r.getContentText().slice(0, 200));
  const arquivo = r.getBlob(), bytes = arquivo.getBytes();
  if (bytes.length < 1000 || Utilities.newBlob(bytes.slice(0, 8)).getDataAsString() !== 'Salted__') throw new Error('A cópia veio incompleta.');
  const pasta = DriveApp.getFolderById(p.getProperty('pasta')), hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  const nome = 'fynance-' + hoje + '.sql.gz.enc', repetidas = pasta.getFilesByName(nome), antigas = [];
  while (repetidas.hasNext()) antigas.push(repetidas.next());
  pasta.createFile(arquivo.setName(nome));
  antigas.forEach((a) => a.setTrashed(true)); // só depois de a nova estar salva
  limpar(pasta, hoje);
  console.log('Cópia salva: ' + nome + ', ' + Math.round(bytes.length / 1024) + ' KB');
}

function limpar(pasta, hoje) {
  const lista = [], todos = pasta.getFiles();
  while (todos.hasNext()) { const a = todos.next(), d = /^fynance-(\d{4}-\d{2}-\d{2})\.sql\.gz\.enc$/.exec(a.getName()); if (d) lista.push({ a: a, dia: d[1] }); }
  sobram(lista.map((x) => x.dia), hoje).forEach((dia) => lista.filter((x) => x.dia === dia).forEach((x) => x.a.setTrashed(true)));
}

// Dias que saem: mais de 30 dias e que não são a primeira cópia do mês.
function sobram(dias, hoje) {
  const limite = new Date(new Date(hoje + 'T00:00:00Z').getTime() - DIAS * 86400000).toISOString().slice(0, 10), ordem = dias.slice().sort();
  return ordem.filter((d) => d < limite && ordem.find((x) => x.slice(0, 7) === d.slice(0, 7)) !== d);
}
