# Avisos no celular, na tela: o convite do Início, o liga e desliga das Configurações, o aviso
# que chega e o que o toque nele abre. O script de verdade escreve e cifra cada aviso, o
# servidor local o abre com as chaves do celular, e o sw.js de verdade o recebe e mostra. Só
# a inscrição no servidor do Google é imitada. Dados inventados. Precisa do Chrome inteiro
# (o reduzido não tem notificação) e do servidor local vazio, no dia 28/12:
#   VAZIO=1 AGORA=2026-12-28T09:00:00 PORTA=8798 node testes/servidor-local.js
# PARTE=convite,recusa,falha,semscript,iphone,config,pessoa,um,varios,velho,sumiu,pagar,contas,formulario,endereco,semrede,largura,textos roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8798')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada20'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'convite,recusa,falha,semscript,iphone,config,pessoa,um,varios,velho,sumiu,pagar,contas,formulario,endereco,semrede,largura,textos').split(',')
CHROME = os.environ.get('CHROME_INTEIRO') or os.environ.get('CHROME', '/usr/bin/google-chrome')
resultados, erros = [], []

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

def mandar(caminho, corpo=None):
    req = urllib.request.Request(RAIZ + caminho, data=json.dumps(corpo or {}).encode(), method='POST', headers={'Content-Type': 'text/plain;charset=utf-8'})
    r = json.loads(urllib.request.urlopen(req).read())
    assert r.get('ok') or caminho == '/exec', r
    return r

def pedir(corpo): return mandar('/exec', dict({'chave': CHAVE, 'quem': 'Eduardo'}, **corpo))
def abas(): return {k: v['linhas'] for k, v in pedir({'acao': 'ler', 'grupos': {}})['abas'].items()}

CE, CG, CARTAO_E, CARTAO_G = 'Conta Eduardo', 'Conta Geovana', 'Cartão Eduardo', 'Cartão Geovana'
conta_de = {'n': 0}

def cod(prefixo):
    conta_de['n'] += 1
    return prefixo + 'TESTE' + str(conta_de['n']).zfill(3)

def gasto(nome, valor, **o):
    l = dict(codigo=cod('L'), data='2026-12-28', tipo='despesa', nome=nome, categoria='Alimentação', valor=valor, conta=CE, destino='', fatura='', deQuem='Casal', situacao='efetivado', parcela='', compra='', recorrencia='', obs='')
    l.update(o)
    e = round(l['valor'] * {'Casal': .5, 'Eduardo': 1, 'Geovana': 0}.get(l['deQuem'], 0), 2)
    l.setdefault('parteE', e); l.setdefault('parteG', round(l['valor'] - e, 2))
    if l['tipo'] not in ('despesa', 'receita'): l['parteE'] = l['parteG'] = l['deQuem'] = ''
    return l

def regra(nome, dia, valor, conta, **o):
    r = dict(codigo=cod('R'), nome=nome, tipo='despesa', categoria='Moradia', valor=valor, conta=conta, deQuem='Casal', pctE=50, frequencia='mensal', inicio=dia, fim='', valorE='fixo', anterior='', lancadaAte='', automatica='não', obs='')
    r.update(o)
    if r['deQuem'] != 'Casal': r['pctE'] = ''
    return r

def ins(aba, d): return {'aba': aba, 'tipo': 'inserir', 'chave': d.get('codigo') or d['nome'], 'dados': d, 'grupo': 'g'}

def gravar(quem, *ops):
    r = pedir({'quem': quem, 'acao': 'gravar', 'grupos': {}, 'ops': list(ops)})
    assert r['ok'] and not r['conflitos'], r
    return r

def lancar(quem, *ls): return gravar(quem, *[ins('lancamentos', l) for l in ls])
def linha(aba, codigo): return next((l for l in abas()[aba] if l.get('codigo') == codigo), None)

def mudar(quem, l, **o):
    atual = linha('lancamentos', l['codigo'])
    return gravar(quem, {'aba': 'lancamentos', 'tipo': 'alterar', 'chave': l['codigo'], 'dados': dict(atual, **o), 'fp': atual['_fp'], 'grupo': 'g'})

def apagar(quem, *ls): return gravar(quem, *[{'aba': 'lancamentos', 'tipo': 'apagar', 'chave': l['codigo'], 'grupo': 'g'} for l in ls])

def semear():
    ops = [dict(aba='configuracoes', tipo='alterar', chave=l['chave'], dados=dict(l, valor='2026-12-01'), fp=l['_fp'], grupo='g') for l in abas()['configuracoes'] if l['chave'] == 'data do ponto de partida']
    ops += [ins('contas', dict(nome=n, tipo='conta corrente', dono=d, saldoInicial=s, dataSaldo='2026-12-01', ativa='sim')) for n, d, s in ((CE, 'Eduardo', 5000), (CG, 'Geovana', 4000))]
    ops += [ins('cartoes', dict(nome=n, dono=d, limite=8000, fechamento=3, vencimento=10, contaPaga=c, ativo='sim')) for n, d, c in ((CARTAO_E, 'Eduardo', CE), (CARTAO_G, 'Geovana', CG))]
    gravar('Eduardo', *ops)

# O celular do teste: a pergunta da permissão e a inscrição são imitadas, com chaves que o
# servidor local conhece. O resto (sw.js, aviso cifrado, notificação) é de verdade.
PRIVADA, P256DH, AUTH = 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg'
IMITA = '''(() => {
  const T = window.__aviso = { resposta: 'granted', demora: 40, noToque: [], assinou: 0 };
  const ler = (k, padrao) => { try { return localStorage.getItem('teste:' + k) || padrao; } catch (e) { return padrao; } };
  Object.defineProperty(Notification, 'permission', { configurable: true, get: () => ler('permissao', '%s') });
  Notification.requestPermission = () => {
    T.noToque.push(navigator.userActivation.isActive);
    const r = Notification.permission === 'default' ? T.resposta : Notification.permission;
    return new Promise(ok => setTimeout(() => { localStorage.setItem('teste:permissao', r); ok(r); }, T.demora));
  };
  const inscricao = () => {
    const s = JSON.parse(ler('inscricao', 'null'));
    return s && { endpoint: s.endereco, options: { applicationServerKey: Uint8Array.from(s.chave).buffer }, toJSON: () => ({ endpoint: s.endereco, keys: { p256dh: '%s', auth: '%s' } }),
      unsubscribe: async () => { localStorage.removeItem('teste:inscricao'); return true; } };
  };
  PushManager.prototype.getSubscription = async () => inscricao();
  PushManager.prototype.subscribe = async o => {
    if (o.userVisibleOnly !== true || o.applicationServerKey.length !== 65 || Notification.permission !== 'granted') throw new TypeError('inscrição pedida do jeito errado');
    if (T.quebra) throw new DOMException('Registration failed - push service error', 'AbortError');
    T.assinou++;
    localStorage.setItem('teste:inscricao', JSON.stringify({ endereco: '%s', chave: [...o.applicationServerKey] }));
    return inscricao();
  };
})()'''

def celular(nav, pessoa='Geovana', largura=390, escuro=False, permissao='default', quando='2026-12-28T15:00:00Z', antes='', endereco='', sw=True):
    endereco = endereco or 'https://fcm.googleapis.com/fcm/send/' + pessoa.lower() + ':abc'
    mandar('/__teste/celular', {'endereco': endereco, 'privada': PRIVADA, 'segredo': AUTH, 'nome': pessoa})
    ctx = nav.new_context(viewport={'width': largura, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR',
                          timezone_id='America/Sao_Paulo', color_scheme='dark' if escuro else 'light', permissions=['notifications'])
    ctx.clock.set_fixed_time(quando)
    ctx.add_init_script(IMITA % (permissao, P256DH, AUTH, endereco) + ';' + antes)
    p = ctx.new_page()
    p.set_default_timeout(6000)
    p.on('pageerror', lambda e: erros.append(f'{pessoa} erro: {e}'))
    p.on('console', lambda m: erros.append(f'{pessoa} console: {m.text}') if m.type == 'error' and 'ERR_INTERNET_DISCONNECTED' not in m.text else None)
    p.goto(BASE)
    p.wait_for_selector('.entrada-tela')
    # Nos celulares o app se instala sozinho, por estar em https.
    if sw: p.evaluate("navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => 1)")
    p.click(f'[data-acao="pessoa"][data-valor="{pessoa}"]')
    p.fill('[data-campo="chave"]', CHAVE)
    p.click('[data-acao="entrar"]')
    p.wait_for_selector('.divida')
    p.wait_for_timeout(700)
    if p.query_selector('.boas-vindas'):
        p.click('[data-acao="comecar"]'); p.wait_for_timeout(350)
    return ctx, p

def ir(p, rota): p.evaluate(f"location.hash = '#/{rota}'"); p.wait_for_timeout(400)
def T(p, sel): return re.sub(r'\s*\n\s*', '\n', p.inner_text(sel)).replace('\xa0', ' ')
def recado(p): return T(p, '.recado span') if p.query_selector('.recado span') else ''
def convite(p): return p.query_selector('section[aria-label="Avisos no celular"]')
def foto(p, nome, inteira=False): p.wait_for_timeout(300); p.screenshot(path=f'{SAIDA}/{nome}.png', full_page=inteira)
def chegaram(): return mandar('/__teste/avisos')['avisos']
def celulares(): return mandar('/__teste/avisos')['celulares']
def limpo(s): return s.replace('\xa0', ' ')
def rota(p): return p.evaluate('location.hash')

# Com os avisos ligados e a primeira notificação já vista.
def ligado(nav, pessoa='Geovana', **k):
    c, p = celular(nav, pessoa, **k)
    p.click('[data-acao="ativar-avisos"]'); p.wait_for_function("!document.querySelector('[data-acao=\"ativar-avisos\"]') && document.querySelector('.recado')"); p.wait_for_timeout(600)
    chegaram()
    return c, p

# Entrega ao sw.js, pelo caminho do próprio Chrome, o que o script mandou.
def entregar(c, p, aviso):
    cdp = c.new_cdp_session(p); regs = []
    cdp.on('ServiceWorker.workerRegistrationUpdated', lambda e: regs.extend(e['registrations']))
    cdp.send('ServiceWorker.enable'); p.wait_for_timeout(250)
    cdp.send('ServiceWorker.deliverPushMessage', {'origin': RAIZ, 'registrationId': regs[-1]['registrationId'], 'data': aviso if isinstance(aviso, str) else json.dumps(aviso['bruto'])})
    p.wait_for_timeout(500); cdp.detach()

def notificacoes(p): return p.evaluate("navigator.serviceWorker.ready.then(r => r.getNotifications()).then(ns => ns.map(n => ({ titulo: n.title, texto: n.body, icone: n.icon, selo: n.badge, etiqueta: n.tag, denovo: n.renotify, abre: n.data.endereco })))")

# O toque na última notificação. O Chrome só deixa abrir e focar janela num toque de verdade,
# então aqui se anota o que o sw.js pediu.
def tocar(c, p, espera=700):
    r = c.service_workers[-1].evaluate('''async () => {
      const ns = await self.registration.getNotifications(), n = ns[ns.length - 1], foi = { abriu: '', focou: 0 };
      self.clients.openWindow = async u => { foi.abriu = u; return null; };
      WindowClient.prototype.focus = async function () { foi.focou++; return this; };
      const ev = new NotificationEvent('notificationclick', { notification: n }); let fim;
      Object.defineProperty(ev, 'waitUntil', { value: x => { fim = x; } });
      self.dispatchEvent(ev); await fim;
      foi.ficaram = (await self.registration.getNotifications()).length;
      return foi;
    }''')
    p.wait_for_timeout(espera)
    return r

# Toque num campo do formulário, posto antes no meio da tela: rente à borda de baixo ele
# fica atrás da barra do Salvar.
def toque(p, sel): p.query_selector(sel).evaluate("e => e.scrollIntoView({ block: 'center' })"); p.wait_for_timeout(120); p.click(sel)
CHAVE_LIGA = '[data-acao="avisos"]'

def folha(p): return T(p, '.fundo-folha:not(.saindo) .folha') if p.query_selector('.fundo-folha:not(.saindo) .folha') else ''
def fechar(p): p.evaluate("import('./js/app.js').then(a => a.app.fecharFolha())"); p.wait_for_timeout(320)

# 1. O convite do Início: aparece uma vez, liga num toque e some.
def parte_convite(nav):
    c, p = celular(nav)
    t = T(p, 'section[aria-label="Avisos no celular"]') if convite(p) else ''
    ok('Quer um aviso quando o Eduardo lançar?' in t and 'Ativar avisos' in t and 'Agora não' in t, f'o convite aparece no Início ({t!r})')
    ok(p.evaluate("document.querySelector('.novidade').getBoundingClientRect().bottom < document.querySelector('.divida').getBoundingClientRect().top"), 'acima de quem deve a quem')
    foto(p, 'convite'); p.evaluate('window.__aviso.demora = 900')
    p.click('[data-acao="ativar-avisos"]'); p.wait_for_timeout(250)
    ok(bool(p.query_selector('.novidade [aria-busy="true"] .girador')) and not p.query_selector('[data-acao="ativar-avisos"]'), 'enquanto liga, o botão mostra que está trabalhando e não aceita outro toque'); foto(p, 'ligando')
    p.wait_for_selector('.recado'); r = recado(p)
    ok(p.evaluate('window.__aviso.noToque') == [True], 'a pergunta do celular sai dentro do toque, como o iPhone exige')
    ok(r == 'Avisos ligados. O primeiro está chegando.' and not convite(p), f'o convite some e o recado confirma ({r!r})')
    as_ = mandar('/__teste/avisos'); cel, av = as_['celulares'], as_['avisos']
    ok(len(cel) == 1 and cel[0]['quem'] == 'Geovana' and cel[0]['app'] == RAIZ + '/' and cel[0]['chave'] == P256DH, 'o script guardou o celular dela')
    ok(len(av) == 1 and av[0]['titulo'] == 'Avisos ligados' and av[0]['texto'] == 'Você vai saber quando o Eduardo lançar algo que mexe com você.', 'e já mandou o primeiro aviso')
    entregar(c, p, av[0]); n = notificacoes(p)
    ok(len(n) == 1 and n[0]['titulo'] == 'Avisos ligados' and n[0]['icone'].endswith('/icones/icone-192.png') and n[0]['selo'].endswith('/icones/aviso-96.png') and n[0]['abre'] == RAIZ + '/#/inicio', f'o celular mostra, com o ícone do app ({n})')
    ok(p.evaluate("Promise.all(['icones/icone-192.png','icones/aviso-96.png'].map(u => fetch(u).then(r => r.ok)))") == [True, True], 'os dois ícones existem')
    p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(900); ok(not convite(p), 'ao abrir de novo, o convite não volta')
    c.close()
    c, p = celular(nav, 'Eduardo'); ok('a Geovana lançar?' in T(p, 'section[aria-label="Avisos no celular"]'), 'para o Eduardo, fala da Geovana'); c.close()

# 2. Agora não, permissão negada e pergunta fechada sem resposta.
def parte_recusa(nav):
    c, p = celular(nav); p.click('[data-acao="sem-avisos"]'); p.wait_for_timeout(300)
    ok(not convite(p) and 'Mais, Configurações' in recado(p), f'Agora não tira o convite e diz onde ligar depois ({recado(p)!r})')
    p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(700); ok(not convite(p) and not celulares(), 'e ele não volta, nem o script guarda nada')
    ir(p, 'configuracoes'); ok(p.get_attribute('[data-acao="avisos"]', 'aria-checked') == 'false', 'em Configurações, aparece desligado'); c.close()
    c, p = celular(nav); p.evaluate("window.__aviso.resposta = 'denied'"); p.click('[data-acao="ativar-avisos"]'); p.wait_for_selector('.recado')
    ok('O celular bloqueou os avisos' in recado(p) and not convite(p), f'negou: diz onde liberar, e o convite some ({recado(p)!r})')
    ir(p, 'configuracoes'); t = T(p, '.campo:has-text("Avisos neste celular")')
    ok('o celular está bloqueando' in t and not p.query_selector('[data-acao="avisos"]'), f'em Configurações, diz que o celular está bloqueando ({t!r})'); foto(p, 'bloqueado', True); c.close()
    c, p = celular(nav); p.evaluate("window.__aviso.resposta = 'default'"); p.click('[data-acao="ativar-avisos"]'); p.wait_for_selector('.recado')
    ok('Sem a sua permissão' in recado(p) and convite(p), f'fechou a pergunta sem responder: o convite continua ({recado(p)!r})'); c.close()

# 3. O que pode dar errado ao ligar.
def parte_falha(nav):
    c, p = celular(nav); mandar('/__teste/rede', {'codigo': 500, 'texto': 'fora do ar'}); p.click('[data-acao="ativar-avisos"]'); p.wait_for_selector('.recado')
    ok('o primeiro não saiu' in recado(p) and not convite(p) and len(celulares()) == 1, f'o servidor de avisos não respondeu: fica ligado e diz ({recado(p)!r})'); mandar('/__teste/rede', {}); c.close()
    mandar('/__teste/semear'); semear(); c, p = celular(nav); p.evaluate('window.__aviso.quebra = true'); p.click('[data-acao="ativar-avisos"]'); p.wait_for_selector('.recado')
    ok('Não deu para ligar agora' in recado(p) and convite(p) and not celulares(), f'a inscrição falhou: o convite continua ({recado(p)!r})'); p.wait_for_timeout(700)
    reg = mandar('/__teste/planilha')['abas']['registro']; ok(any('ligar os avisos' in str(x) and 'push service error' in str(x) for x in reg), 'e o motivo vai para a aba registro')
    p.evaluate('window.__aviso.quebra = false'); p.click('[data-acao="ativar-avisos"]'); p.wait_for_function("!document.querySelector('section[aria-label=\"Avisos no celular\"]')"); ok(len(celulares()) == 1, 'na segunda tentativa, liga'); c.close()
    c, p = celular(nav, sw=False)
    c.set_offline(True); p.click('[data-acao="ativar-avisos"]'); p.wait_for_timeout(300); ok(bool(p.query_selector('.novidade [aria-busy="true"]')), 'app ainda se instalando: espera'); p.wait_for_selector('.recado', timeout=12000)
    ok('ainda está se instalando' in recado(p) and convite(p), f'e desiste em dez segundos, com o motivo ({recado(p)!r})'); c.close()

# 4. Script antigo, ou novo e sem autorização: nada aparece, e o app segue igual.
def parte_semscript(nav):
    mandar('/__teste/script-antigo', {'ligado': True, 'sem': []}); c, p = celular(nav)
    ir(p, 'configuracoes'); a = 'Avisos neste celular' in T(p, '#app'); ir(p, 'inicio'); ok(not convite(p) and not a, 'com o script antigo, nem convite nem linha em Configurações')
    mandar('/__teste/script-antigo', {'ligado': False}); p.evaluate("import('./js/dados.js').then(d => d.sincronizar())"); p.wait_for_timeout(1500); ok(bool(convite(p)), 'publicou o script novo: o convite aparece na conversa seguinte'); c.close()
    mandar('/__teste/semear'); mandar('/__teste/rede', {'autorizada': False}); semear(); c, p = celular(nav); ok(not convite(p), 'script novo sem autorização: ainda sem convite')
    mandar('/__teste/rede', {}); mandar('/__teste/preparar'); p.evaluate("import('./js/dados.js').then(d => d.sincronizar())"); p.wait_for_timeout(1500); ok(bool(convite(p)), 'autorizou: o convite aparece sem fechar o app'); c.close()

# 5. Celular que não recebe do jeito que está aberto.
def parte_iphone(nav):
    for nome, antes, texto in (('iPhone no navegador', "delete window.PushManager; Object.defineProperty(navigator, 'standalone', { value: false })", 'abra o app pelo ícone na tela de início'),
                               ('iPhone antigo', "delete window.PushManager; Object.defineProperty(navigator, 'standalone', { value: true })", 'precisa do iOS 16.4 ou mais novo'),
                               ('outro navegador', 'delete window.PushManager', 'abra o app pelo Chrome')):
        c, p = celular(nav, antes=antes, sw=False); sem = not convite(p); ir(p, 'configuracoes'); t = T(p, '.campo:has-text("Avisos neste celular")')
        ok(sem and texto in t and not p.query_selector('[data-acao="avisos"]'), f'{nome}: sem convite, e Configurações diz o que falta ({t!r})'); c.close()
    c, p = celular(nav, antes="Object.defineProperty(navigator, 'standalone', { value: true })"); ok(bool(convite(p)), 'iPhone pelo ícone, com iOS novo: o convite aparece'); c.close()

# 6. Liga e desliga em Configurações.
def parte_config(nav):
    c, p = ligado(nav); ir(p, 'configuracoes'); p.fill('[data-campo="divisao"]', '55')
    ok(p.get_attribute('[data-acao="avisos"]', 'aria-checked') == 'true' and 'quando o Eduardo lançar algo que mexe com você' in T(p, '.campo:has-text("Avisos neste celular")'), 'ligado no Início, aparece ligado aqui'); foto(p, 'config', True)
    toque(p, CHAVE_LIGA); p.wait_for_timeout(700)
    ok(p.get_attribute('[data-acao="avisos"]', 'aria-checked') == 'false' and recado(p) == 'Avisos desligados neste celular' and not celulares() and p.evaluate("localStorage.getItem('teste:inscricao')") is None, 'desliga na hora, no celular e no script')
    ok(p.input_value('[data-campo="divisao"]') == '55', 'sem perder o que estava sendo mudado na tela')
    lancar('Eduardo', gasto('Mercado', 100)); mandar('/__teste/passar', {'segundos': 150}); ok(not chegaram(), 'desligado, nada é mandado')
    ir(p, 'inicio'); ok(not convite(p), 'e o convite não volta'); ir(p, 'configuracoes'); p.evaluate('window.__aviso.demora = 700'); toque(p, CHAVE_LIGA); p.wait_for_timeout(200)
    ok(p.get_attribute('[data-acao="avisos"]', 'aria-checked') == 'true' and p.is_disabled('[data-acao="avisos"]'), 'ao ligar, a chave muda na hora e espera')
    p.wait_for_function("document.querySelector('.recado') && document.querySelector('.recado').textContent.includes('Avisos ligados')"); ok(not p.is_disabled('[data-acao="avisos"]') and len(celulares()) == 1, 'ligou de novo')
    ok(p.evaluate("getComputedStyle(document.querySelector('[data-acao=\"avisos\"]')).width") == '52px', 'a chave é a mesma das outras telas'); c.close()

# 7. Trocar de pessoa, sair, conferir uma vez por dia e chave nova do script.
def parte_pessoa(nav):
    c, p = ligado(nav); ir(p, 'configuracoes'); toque(p, '[data-acao="trocar-pessoa"]'); p.wait_for_timeout(1200)
    cel = celulares(); ok(len(cel) == 1 and cel[0]['quem'] == 'Eduardo' and not chegaram(), f'trocou de pessoa: o celular passa a receber o da outra, sem aviso repetido ({[x["quem"] for x in cel]})')
    ir(p, 'inicio'); pedidos = []; p.on('request', lambda r: pedidos.append(r.post_data) if r.method == 'POST' and '"avisos"' in (r.post_data or '') else None)
    p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(4500); ok(not pedidos, 'no mesmo dia, abrir de novo não conversa com o script sobre avisos')
    c.clock.set_fixed_time('2026-12-29T15:00:00Z'); mandar('/__teste/agora', {'agora': '2026-12-29T12:00:00'}); p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(4500)
    ok(len(pedidos) == 1 and '"conferir"' in pedidos[0] and not chegaram(), f'no dia seguinte, confere uma vez, calado ({len(pedidos)})')
    ir(p, 'configuracoes'); toque(p, '[data-acao="sair"]'); p.wait_for_timeout(300); p.click('.folha [data-acao="sim"]'); p.wait_for_selector('.entrada-tela'); p.wait_for_timeout(900)
    ok(not celulares() and p.evaluate("[localStorage.getItem('teste:inscricao'), localStorage.getItem('financas:avisos')]") == [None, None], 'sair do celular desliga os avisos dele'); c.close()

# 8. Um lançamento: do que o Eduardo grava ao que abre no toque.
def parte_um(nav):
    c, p = ligado(nav); l = gasto('Combustível', 200, categoria='Transporte'); lancar('Eduardo', l); mandar('/__teste/passar', {'segundos': 150}); a = chegaram()
    ok(len(a) == 1 and limpo(a[0]['titulo']) == 'Eduardo lançou Combustível, R$ 200,00' and limpo(a[0]['texto']) == 'Do casal, sua parte é R$ 100,00. Agora você deve R$ 100,00 a ele.', f'o aviso sai com o texto combinado ({a})')
    entregar(c, p, a[0]); ir(p, 'contas'); r = tocar(c, p, 1500)
    ok(r == {'abriu': '', 'focou': 1, 'ficaram': 0}, f'com o app aberto, usa a janela dele e tira a notificação ({r})')
    f = folha(p); ok('Combustível' in f and 'R$ 200,00' in f and 'sua parte R$ 100,00' in f and 'Lançado por Eduardo' in f, f'abre o lançamento, que ainda não estava no celular ({f[:90]!r})'); foto(p, 'um')
    ok(rota(p) == '#/contas' and 'Contas' in T(p, 'h1'), 'por cima da tela em que ela estava'); fechar(p)
    # Com o app fechado, o aviso abre o endereço numa janela nova.
    p2 = c.new_page(); p.close(); p2.goto(a[0]['abre']); p2.wait_for_selector('.folha'); p2.wait_for_timeout(300)
    ok('Combustível' in folha(p2) and rota(p2) == '#/inicio' and bool(p2.query_selector('.divida')), 'com o app fechado, abre o Início com o lançamento por cima'); fechar(p2)
    p2.reload(); p2.wait_for_selector('.divida'); p2.wait_for_timeout(700); ok(not folha(p2), 'abrir de novo não repete'); c.close()

# 9. Vários de uma vez: a lista, com as parcelas somadas e a parte dela no fim.
def parte_varios(nav):
    c, p = ligado(nav); compra = cod('C')
    ls = [gasto('Mercado', 186.4), gasto('Farmácia', 45.6, categoria='Saúde')] + [gasto('Tênis', 60, categoria='Compras', conta=CARTAO_E, data=d, fatura=f, parcela=f'{i + 1}/3', compra=compra) for i, (d, f) in enumerate((('2026-12-28', '2027-01'), ('2027-01-28', '2027-02'), ('2027-02-28', '2027-03')))]
    lancar('Eduardo', *ls[:1]); mandar('/__teste/passar', {'segundos': 60}); lancar('Eduardo', *ls[1:]); mandar('/__teste/passar', {'segundos': 260}); a = chegaram()
    ok(len(a) == 1 and limpo(a[0]['titulo']) == 'Eduardo lançou 3 gastos, R$ 412,00', f'um aviso só ({[limpo(x["titulo"]) for x in a]})'); entregar(c, p, a[0]); tocar(c, p, 1500); f = folha(p)
    ok(re.match('Eduardo lançou 3 gastos\nhoje, das 9h0\\d às 9h0\\d\n', f) and p.locator('.folha .lista .item').count() == 3, f'a lista, com o horário ({f[:60]!r})')
    ok('3x' in f and '180,00' in f and '60,00' not in f and f.endswith('Sua parte\nR$ 206,00'), f'a parcelada vem inteira e o fim soma a parte dela ({f!r})'); foto(p, 'varios')
    p.click('.folha .item:has-text("Mercado")'); p.wait_for_timeout(450); ok('186,40' in folha(p) and 'Editar' in folha(p), 'tocar num deles abre ele'); fechar(p)
    p.click('[data-acao="visao"][data-valor="eu"]'); p.wait_for_timeout(300); tocar_rota(p, a[0]); f = folha(p); ok('186,40' in f and 'sua parte de' not in f and f.endswith('R$ 206,00'), f'na visão Eu, mostra o valor inteiro do mesmo jeito'); fechar(p)
    p.click('[data-acao="visao"][data-valor="casal"]'); novo = gasto('Presente', 90, categoria='Compras'); lancar('Eduardo', novo); mudar('Eduardo', ls[0], valor=200, parteE=100, parteG=100); apagar('Eduardo', ls[1]); mandar('/__teste/passar', {'segundos': 150}); a = chegaram()
    ok(limpo(a[0]['titulo']) == 'Eduardo mexeu em 3 lançamentos', 'mudou, lançou e apagou'); entregar(c, p, a[0]); c.clock.set_fixed_time('2026-12-28T15:10:00Z'); tocar(c, p, 2500); f = folha(p)
    ok(f.startswith('Eduardo mexeu nestes lançamentos') and 'Presente' in f and '200,00' in f and 'Farmácia' not in f and 'Sua parte' not in f, f'mostra os que existem, já com o valor novo ({f!r})'); c.close()

# O iPhone novo abre sozinho: troca o endereço do app aberto pelo do aviso.
def tocar_rota(p, aviso, espera=900): p.evaluate('u => { location.href = u; }', aviso['abre']); p.wait_for_timeout(espera)

# 10. A cópia do celular está velha: a planilha vem antes de abrir.
def parte_velho(nav):
    c, p = ligado(nav); l = gasto('Combustível', 200); lancar('Eduardo', l); mandar('/__teste/passar', {'segundos': 150}); a = chegaram(); entregar(c, p, a[0]); tocar(c, p, 1500); fechar(p)
    mudar('Eduardo', l, valor=220, parteE=110, parteG=110); mandar('/__teste/passar', {'segundos': 150}); a = chegaram(); ok(limpo(a[0]['texto']).startswith('Era R$ 200,00. Sua parte passou a R$ 110,00.'), 'mudou depois do aviso: avisa de novo'); entregar(c, p, a[0])
    c.clock.set_fixed_time('2026-12-28T15:20:00Z'); mandar('/__teste/atraso', {'ms': 1200}); tocar(c, p, 500)
    ok(bool(p.query_selector('.puxador.girando')) and not folha(p), 'enquanto busca, mostra que está atualizando, em vez do valor velho'); foto(p, 'buscando')
    p.wait_for_selector('.folha'); p.wait_for_timeout(300); ok('R$ 220,00' in folha(p), 'e abre com o valor novo'); mandar('/__teste/atraso', {'ms': 300}); c.close()

# 11. O que não está mais lá.
def parte_sumiu(nav):
    c, p = ligado(nav); l, m = gasto('Padaria', 18), gasto('Feira', 30); lancar('Eduardo', l, m); mandar('/__teste/passar', {'segundos': 150}); a = chegaram()[0]
    apagar('Eduardo', l); mandar('/__teste/passar', {'segundos': 150}); b = chegaram()[0]; ok(limpo(b['titulo']) == 'Eduardo apagou Padaria, R$ 18,00' and b['abre'].endswith('#/divida'), 'apagou: o aviso leva a quem deve a quem')
    c.clock.set_fixed_time('2026-12-28T15:20:00Z'); entregar(c, p, a); tocar(c, p, 2500); f = folha(p); ok('Feira' in f and 'Padaria' not in f, f'do aviso antigo, sobra o que ainda existe ({f[:60]!r})'); fechar(p)
    entregar(c, p, b); tocar(c, p, 900); ok(rota(p) == '#/divida' and 'Quem deve a quem' in T(p, 'h1') and not folha(p), 'o toque no de apagado abre quem deve a quem')
    p.click('[data-acao="voltar"]'); p.wait_for_timeout(500); ok(rota(p) == '#/inicio', 'e o voltar volta para o Início')
    apagar('Eduardo', m); c.clock.set_fixed_time('2026-12-28T15:40:00Z'); tocar_rota(p, a, 2500); ok(recado(p) == 'Esses lançamentos não estão mais na planilha.' and not folha(p), f'nada sobrou: diz isso ({recado(p)!r})')
    tocar_rota(p, {'abre': RAIZ + '/index.html' + p.evaluate('location.search') + '#/aviso/LNADA'}); ok(recado(p) == 'Esse lançamento não está mais na planilha.', 'e no singular'); c.close()

# 12. O lembrete da manhã: abre a conta com o que falta para marcar como paga.
def parte_pagar(nav):
    c, p = ligado(nav, 'Eduardo'); r = regra('Internet', '2026-12-28', 110, CE); gravar('Eduardo', ins('recorrencias', r)); mandar('/__teste/agora', {'agora': '2026-12-28T09:20:00'}); mandar('/__teste/manha'); a = chegaram()
    ok(len(a) == 1 and limpo(a[0]['titulo']) == 'Hoje vence Internet, R$ 110,00' and limpo(a[0]['texto']) == 'Sai da sua conta Eduardo. Depois de pagar, toque aqui para marcar como paga.', f'o lembrete sai com o texto combinado ({a})')
    entregar(c, p, a[0]); n = notificacoes(p); ok(n[-1]['etiqueta'] == 'lembrete' and n[-1]['denovo'], 'o lembrete de amanhã toma o lugar do de hoje, e toca de novo')
    c.clock.set_fixed_time('2026-12-28T15:10:00Z'); tocar(c, p, 2500); f = folha(p); ok('Confirmar que pagou' in f and 'Internet' in f and p.input_value('.folha [data-folha="valor"]') == '110,00', f'abre pronta para marcar como paga ({f[:70]!r})'); foto(p, 'pagar')
    p.click('.folha [data-acao="sim"]'); p.wait_for_timeout(1500); l = [x for x in abas()['lancamentos'] if x['nome'] == 'Internet']; ok(len(l) == 1 and l[0]['situacao'] == 'efetivado' and l[0]['valor'] == 110 and l[0]['recorrencia'] == r['codigo'], 'e um toque marca')
    tocar_rota(p, a[0], 2500); ok(recado(p) == 'A conta Internet já foi paga em 28/12.' and not folha(p), f'tocar de novo diz que já foi paga ({recado(p)!r})')
    mandar('/__teste/agora', {'agora': '2026-12-29T09:20:00'}); mandar('/__teste/manha'); ok(not chegaram(), 'paga, não lembra mais'); c.close()

# 13. Fatura, planejado e várias contas.
def parte_contas(nav):
    c, p = ligado(nav, 'Eduardo'); plano = dict(codigo='PTESTE1', nome='Colchão', categoria='Compras', valor=900, data='2026-12-28', conta=CE, parcelas=1, deQuem='Casal', pctE=50, obs='', ligado='sim', lancamento='')
    gravar('Eduardo', ins('planejados', plano)); mandar('/__teste/agora', {'agora': '2026-12-28T09:20:00'}); mandar('/__teste/manha'); a = chegaram(); ok(limpo(a[0]['titulo']) == 'Colchão, planejado para hoje, R$ 900,00', f'o planejado do dia ({limpo(a[0]["titulo"])!r})')
    c.clock.set_fixed_time('2026-12-28T15:10:00Z'); tocar_rota(p, a[0], 2500); ok('Confirmar que pagou' in folha(p) and 'Colchão' in folha(p), 'abre a confirmação dele'); p.click('.folha [data-acao="sim"]'); p.wait_for_timeout(1500); tocar_rota(p, a[0], 1200); ok('Colchão já foi paga' in recado(p), f'e depois diz que já foi ({recado(p)!r})')
    lancar('Eduardo', gasto('Sapato', 300, conta=CARTAO_E, deQuem='Eduardo', data='2026-12-20', fatura='2027-01', categoria='Compras')); mandar('/__teste/agora', {'agora': '2027-01-10T09:20:00'}); mandar('/__teste/manha'); a = chegaram(); ok(limpo(a[0]['titulo']) == 'Hoje vence Fatura Cartão Eduardo, R$ 300,00', f'a fatura, no vencimento ({limpo(a[0]["titulo"])!r})')
    c.clock.set_fixed_time('2027-01-10T15:00:00Z'); tocar_rota(p, a[0], 2500); ok('Pagar a fatura de jan/2027' in folha(p) and p.input_value('.folha [data-folha="valor"]') == '300,00', f'abre o pagamento dela ({folha(p)[:60]!r})'); foto(p, 'fatura'); p.click('.folha [data-acao="sim"]'); p.wait_for_timeout(1500)
    tocar_rota(p, a[0], 1200); ok(recado(p) == 'A fatura Cartão Eduardo já está paga.', f'paga, diz isso ({recado(p)!r})')
    gravar('Eduardo', ins('recorrencias', regra('Luz', '2027-01-11', 90, CE)), ins('recorrencias', regra('Água', '2027-01-11', 60, CE)), *[ins('lancamentos', gasto(f'Compra {i}', 50 + i, data='2027-01-0' + str(i + 1))) for i in range(6)])
    mandar('/__teste/agora', {'agora': '2027-01-11T09:20:00'}); mandar('/__teste/manha'); a = chegaram(); ok(limpo(a[0]['titulo']) == 'Hoje vencem 2 contas, R$ 150,00' and a[0]['abre'].endswith('#/pagar'), 'duas no mesmo dia, um aviso')
    c.clock.set_fixed_time('2027-01-11T15:00:00Z'); ir(p, 'contas'); p.evaluate("import('./js/app.js').then(a => { a.app.mes = '2027-03' })"); entregar(c, p, a[0]); tocar(c, p, 2500); topo = p.evaluate("(e => e && e.getBoundingClientRect().top)(document.querySelector('.faltam'))")
    ok(rota(p) == '#/inicio' and topo is not None and -5 <= topo < 500 and 'Luz' in T(p, '.faltam') and 'Água' in T(p, '.faltam') and 'Janeiro' in T(p, '.mes-nav'), f'o toque abre o Falta pagar do mês ({topo})'); foto(p, 'falta-pagar'); c.close()

# 14. No meio de um lançamento, o aviso não joga fora o que foi digitado.
def parte_formulario(nav):
    c, p = ligado(nav); l = gasto('Combustível', 200); lancar('Eduardo', l); mandar('/__teste/passar', {'segundos': 150}); a = chegaram()[0]; entregar(c, p, a)
    p.click('.barra [data-acao="lancar"]'); p.wait_for_selector('[data-campo="valor"]'); p.fill('[data-campo="valor"]', '3750'); p.fill('[data-campo="nome"]', 'Livraria'); p.wait_for_timeout(200); c.clock.set_fixed_time('2026-12-28T15:10:00Z'); tocar(c, p, 2500)
    ok('Combustível' in folha(p) and rota(p) == '#/lancar', 'abre por cima do lançamento novo'); fechar(p); ok(p.input_value('[data-campo="nome"]') == 'Livraria' and '37,50' in p.input_value('[data-campo="valor"]'), 'e o que estava digitado continua lá')
    p.click('[data-acao="fechar"]'); p.wait_for_timeout(500); ok(rota(p) == '#/inicio', 'e fechar o lançamento volta para onde ela estava'); c.close()

# 15. O caminho do iPhone novo: o endereço do app muda para o do aviso.
def parte_endereco(nav):
    c, p = ligado(nav); l = gasto('Combustível', 200); lancar('Eduardo', l); mandar('/__teste/passar', {'segundos': 150}); a = chegaram()[0]; ir(p, 'categoria/' + 'Alimenta%C3%A7%C3%A3o'); antes = rota(p)
    c.clock.set_fixed_time('2026-12-28T15:10:00Z'); p.evaluate("r => { location.hash = '#/aviso/' + r; }", l['codigo']); p.wait_for_timeout(2300); ok('Combustível' in folha(p) and rota(p) == antes and 'Alimentação' in T(p, 'h1'), f'abre por cima, e o endereço da tela volta ({rota(p)})'); fechar(p)
    p.evaluate("location.hash = '#/divida'"); p.wait_for_timeout(500); ok('Quem deve a quem' in T(p, 'h1'), 'as telas comuns abrem pelo endereço')
    pay = json.loads(json.dumps(a['bruto'])); ok(set(pay) == {'web_push', 'notification'} and pay['web_push'] == 8030 and pay['notification']['navigate'] == RAIZ + '/#/aviso/' + l['codigo'] and pay['notification']['title'] and pay['notification']['lang'] == 'pt-BR', f'o aviso vai no formato que o iPhone novo abre sozinho ({pay})')
    entregar(c, p, 'isto não é json'); n = notificacoes(p); ok(n and n[-1]['titulo'] == 'Finanças do casal', 'aviso sem texto ainda mostra alguma coisa, porque o iPhone corta quem não mostra'); c.close()

# 16. Sem internet na hora do toque.
def parte_semrede(nav):
    c, p = ligado(nav); l = gasto('Combustível', 200); lancar('Eduardo', l); mandar('/__teste/passar', {'segundos': 150}); a = chegaram()[0]; entregar(c, p, a); c.set_offline(True); c.clock.set_fixed_time('2026-12-28T15:10:00Z'); tocar(c, p, 2500)
    ok(recado(p) == 'Sem conexão com a planilha. Tente de novo daqui a pouco.' and not folha(p), f'o que não está no celular pede conexão ({recado(p)!r})'); c.set_offline(False); tocar_rota(p, {'abre': f'{RAIZ}/index.html{p.evaluate("location.search")}#/aviso/{l["codigo"]}'}, 2500); ok('Combustível' in folha(p), 'com a internet de volta, abre'); fechar(p)
    c.set_offline(True); c.clock.set_fixed_time('2026-12-28T15:40:00Z'); tocar_rota(p, {'abre': f'{RAIZ}/index.html{p.evaluate("location.search")}#/aviso/{l["codigo"]}'}, 2500); ok('Combustível' in folha(p), 'sem internet de novo, abre o que já está na cópia'); fechar(p)
    ir(p, 'configuracoes'); toque(p, CHAVE_LIGA); p.wait_for_timeout(600); ok(p.get_attribute('[data-acao="avisos"]', 'aria-checked') == 'false' and p.evaluate("localStorage.getItem('teste:inscricao')") is None, 'desligar vale mesmo sem internet'); c.close()

# 17. Celulares estreitos e tema escuro.
def parte_largura(nav):
    for larg, escuro in ((320, False), (360, True), (430, False)):
        c, p = celular(nav, largura=larg, escuro=escuro); cabe = lambda qual: ok(p.evaluate('l => innerWidth === l && document.documentElement.scrollWidth <= l && [...document.querySelectorAll(".novidade *, .campo *, .folha *")].every(e => e.closest(".oculto") || e.getBoundingClientRect().right <= l + 1)', larg), f'{larg}: {qual} cabe na tela')
        cabe('o convite'); foto(p, f'convite-{larg}'); b = [e.bounding_box() for e in p.query_selector_all('.novidade .fila button')]; ok(all(x['height'] >= 44 for x in b) and b[0]['y'] == b[1]['y'] or larg == 320, f'{larg}: os dois botões lado a lado, com altura para o dedo ({[round(x["height"]) for x in b]})')
        p.click('[data-acao="ativar-avisos"]'); p.wait_for_selector('.recado'); cabe('o recado'); ir(p, 'configuracoes'); cabe('a linha em Configurações'); foto(p, f'config-{larg}', True)
        lancar('Eduardo', *[gasto(n, v) for n, v in (('Mercado da esquina com nome comprido', 1234.56), ('Farmácia', 45.6), ('Padaria', 18))]); mandar('/__teste/passar', {'segundos': 150}); a = [x for x in chegaram() if 'lançou' in x['titulo']]; ir(p, 'inicio'); c.clock.set_fixed_time('2026-12-28T15:10:00Z'); tocar_rota(p, a[0], 2500); cabe('a lista'); foto(p, f'varios-{larg}'); c.close()
        mandar('/__teste/semear'); semear()

# 18. Sem travessão, sem palavra de programa e com a versão nova.
def parte_textos(nav):
    c, p = celular(nav); vistos = {'convite': T(p, '#app')}; p.click('[data-acao="ativar-avisos"]'); p.wait_for_selector('.recado'); vistos['recado'] = recado(p); ir(p, 'configuracoes'); vistos['config'] = T(p, '#app'); ir(p, 'mais'); vistos['mais'] = T(p, '#app')
    lancar('Eduardo', gasto('Mercado', 100), gasto('Feira', 40)); mandar('/__teste/passar', {'segundos': 150}); a = chegaram()[-1]; vistos['aviso'] = a['titulo'] + a['texto']; c.clock.set_fixed_time('2026-12-28T15:10:00Z'); tocar_rota(p, a, 2500); vistos['lista'] = folha(p)
    ruins = [k for k, t in vistos.items() if not t or re.search('[\u2013\u2014\u2015]|--|undefined|NaN|null|push|script', t)]; ok(not ruins, f'nenhum travessão nem palavra de programa ({ruins})')
    v = [re.search(r"VERSAO = '([^']+)'", open(os.path.join(os.path.dirname(__file__), '..', f), encoding='utf-8').read()).group(1) for f in ('js/config.js', 'sw.js')]; ok(v[0] == v[1] and v[0] in vistos['mais'], f'a versão é a mesma no app e no sw.js, e aparece em Mais ({v})')
    ok(p.evaluate("caches.keys().then(k => caches.open(k[0])).then(c => Promise.all([c.match('js/avisos.js'), c.match('icones/aviso-96.png')])).then(r => r.every(Boolean))"), 'os arquivos novos ficam guardados para abrir sem internet'); c.close()

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    for parte in PARTES:
        mandar('/__teste/semear'); mandar('/__teste/rede', {}); mandar('/__teste/script-antigo', {'ligado': False}); mandar('/__teste/atraso', {'ms': 300}); semear()
        try:
            globals()['parte_' + parte](nav)
        except Exception as e:
            ok(False, f'{parte} parou no meio: {str(e)[:1500]} (linha {e.__traceback__.tb_next.tb_lineno if e.__traceback__.tb_next else "?"})')
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
