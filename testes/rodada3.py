# Conferência da terceira rodada (06/12): carregamento, cabeçalho baixo, modo
# escuro, filtros numa linha, folhas que fecham arrastando, atalhos da divisão,
# erro no campo, boas-vindas, atalho do ícone e a divisão padrão que valia errado.
# Precisa do servidor local: node testes/servidor-local.js
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8787/index.html?script=http://localhost:8787/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada3'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
FRASE = 'Frase de teste para a Geovana ❤️'
resultados, erros = [], []

def teste(api, corpo=None):
    req = urllib.request.Request('http://localhost:8787/__teste/' + api, data=json.dumps(corpo or {}).encode(), method='POST')
    return json.loads(urllib.request.urlopen(req).read())

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

def celular(nav, pessoa, esquema='light', movimento='no-preference'):
    ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                          locale='pt-BR', timezone_id='America/Sao_Paulo', color_scheme=esquema, reduced_motion=movimento)
    ctx.clock.set_fixed_time(os.environ.get('HORA_FIXA', '2026-12-04T12:00:00Z'))
    p = ctx.new_page()
    p.on('pageerror', lambda e: erros.append(f'{pessoa} erro: {e}'))
    p.on('console', lambda m: erros.append(f'{pessoa} console: {m.text}') if m.type == 'error' else None)
    p.goto(BASE)
    p.wait_for_selector('.entrada-tela')
    p.click(f'[data-acao="pessoa"][data-valor="{pessoa}"]')
    p.fill('[data-campo="chave"]', CHAVE)
    return ctx, p

def entrar(p):
    p.click('[data-acao="entrar"]')
    p.wait_for_selector('.divida')
    p.wait_for_timeout(700)

def arrastar(p, seletor, dy, passos=8):
    # Arrasta com o dedo de verdade, em eventos de toque.
    p.evaluate("""([sel, dy, passos]) => {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + 20;
      const toque = yy => new Touch({ identifier: 1, target: el, clientX: x, clientY: yy });
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [toque(y)], bubbles: true, cancelable: true }));
      for (let i = 1; i <= passos; i++) el.dispatchEvent(new TouchEvent('touchmove', { touches: [toque(y + dy * i / passos)], bubbles: true, cancelable: true }));
      el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [toque(y + dy)], bubbles: true, cancelable: true }));
    }""", [seletor, dy, passos])

teste('semear')
# A frase de boas-vindas mora na planilha.
cfg = teste('planilha')['abas']['configurações']
linha_msg = next(i + 1 for i, r in enumerate(cfg) if str(r[0]).lower() == 'mensagem de boas-vindas para a geovana')
teste('editar', {'aba': 'configurações', 'linha': linha_msg, 'coluna': 'valor', 'valor': FRASE})

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome')

    # Entrar: o botão vira um círculo girando enquanto confere a chave.
    teste('atraso', {'ms': 1500})
    cE, edu = celular(nav, 'Eduardo')
    edu.click('[data-acao="entrar"]')
    edu.wait_for_timeout(300)
    ok(edu.query_selector('[data-acao="entrar"] .girador') is not None, 'Entrar: círculo girando enquanto confere a chave')
    edu.wait_for_selector('.divida', timeout=10000)
    teste('atraso', {'ms': 300})
    edu.wait_for_timeout(900)

    # Cabeçalho baixo e sem a linha "Atualizado às" quando está tudo certo.
    ok(edu.query_selector('.mes-visao .mes-nav') is not None and edu.query_selector('.mes-visao .seg.mini') is not None, 'Início: meses e Casal/Eu na mesma linha')
    ok('Atualizado às' not in edu.inner_text('#app'), 'Início: sem a linha "Atualizado às"')
    topo_saldo = edu.eval_on_selector('[aria-label="Saldo"]', 'e => e.getBoundingClientRect().top')
    ok(topo_saldo < 260, f'Início: o cartão Saldo começa mais acima ({int(topo_saldo)} pontos do topo)')
    edu.screenshot(path=f'{SAIDA}/01-inicio.png')
    edu.evaluate('location.hash = "#/mais"'); edu.wait_for_timeout(400)
    ok('Atualizado às' in edu.inner_text('#app'), 'Mais: mostra a hora da última atualização')
    edu.evaluate('location.hash = "#/inicio"'); edu.wait_for_timeout(400)

    # Puxar a tela: círculo que acompanha o dedo, gira e a tela fica meio transparente.
    teste('atraso', {'ms': 1200})
    arrastar(edu, '#app', 150)
    edu.wait_for_timeout(250)
    girando = edu.query_selector('.puxador.girando') is not None
    transparente = edu.evaluate('document.body.classList.contains("atualizando-tela")')
    edu.screenshot(path=f'{SAIDA}/02-puxando.png')
    ok(girando and transparente, 'puxar: círculo girando e tela meio transparente')
    edu.wait_for_selector('.puxador.feito', timeout=6000)
    edu.wait_for_timeout(900)
    ok(edu.query_selector('.puxador') is None and not edu.evaluate('document.body.classList.contains("atualizando-tela")'), 'puxar: ao terminar, o círculo some e a tela volta')
    # Atualização automática: só o círculo pequeno, sem apagar a tela.
    edu.wait_for_function('document.body.dataset.sincronia === "ok"')
    edu.evaluate('import("./js/dados.js").then(d => { d.sincronizar(); })')
    edu.wait_for_timeout(600)
    mini = edu.query_selector('.mini-carregando') is not None
    edu.screenshot(path=f'{SAIDA}/03-automatica.png')
    ok(mini and not edu.evaluate('document.body.classList.contains("atualizando-tela")'), 'automática: círculo pequeno, tela normal')
    edu.wait_for_timeout(1500)
    ok(edu.query_selector('.mini-carregando') is None, 'automática: o círculo pequeno some no fim')
    teste('atraso', {'ms': 300})

    # Tudo, Entradas e Saídas numa linha só; a busca e o Filtrar na de baixo.
    edu.evaluate('location.hash = "#/lancamentos"'); edu.wait_for_timeout(400)
    linhas_de = lambda sel: edu.eval_on_selector_all(sel, 'es => es.map(e => Math.round(e.getBoundingClientRect().top))')
    tops, busca = linhas_de('.quais button'), linhas_de('.procura > *')
    ok(len(tops) == 3 and len(set(tops)) == 1 and len(busca) == 2 and len(set(busca)) == 1, 'Lançamentos: as três abas ficam numa linha só, e a busca e o Filtrar em outra')
    edu.screenshot(path=f'{SAIDA}/04-lancamentos.png')

    # Folha que fecha arrastando para baixo.
    edu.click('.item:has(.nome:text-is("Carrefour"))')
    edu.wait_for_selector('.folha'); edu.wait_for_timeout(350)
    arrastar(edu, '.folha', 220)
    edu.wait_for_timeout(450)
    ok(edu.query_selector('.fundo-folha') is None, 'folha: fecha arrastando para baixo')
    edu.click('.item:has(.nome:text-is("Carrefour"))')
    edu.wait_for_selector('.folha'); edu.wait_for_timeout(350)
    arrastar(edu, '.folha', 40)
    edu.wait_for_timeout(450)
    ok(edu.query_selector('.fundo-folha') is not None, 'folha: um puxão pequeno não fecha')
    edu.evaluate('document.querySelector(".fundo-folha").click()'); edu.wait_for_timeout(400)

    # Erro no próprio campo e atalhos da divisão.
    edu.click('.barra .mais'); edu.wait_for_selector('[data-campo="valor"]')
    edu.keyboard.type('8000')
    edu.click('[data-acao="salvar"]'); edu.wait_for_timeout(500)
    erro = edu.query_selector('.erro-campo')
    ok(erro is not None and 'Falta o nome' in erro.inner_text() and edu.query_selector('.campo.erro [data-campo="nome"]') is not None, 'lançar: o aviso aparece no campo do nome')
    edu.screenshot(path=f'{SAIDA}/05-erro-no-campo.png')
    edu.fill('[data-campo="nome"]', 'Jantar'); edu.dispatch_event('[data-campo="nome"]', 'input')
    ok(edu.query_selector('.erro-campo') is None, 'lançar: o aviso some quando a pessoa digita')
    edu.click('[data-acao="dequem"][data-valor="Casal"]')
    edu.click('[data-acao="divisao"]'); edu.wait_for_selector('.atalhos')
    edu.screenshot(path=f'{SAIDA}/06-divisao.png')
    edu.click('.atalhos [data-pct="60"]'); edu.wait_for_timeout(400)
    ok('60%' in edu.inner_text('#app'), 'divisão: o atalho 60/40 entra no lançamento')
    edu.click('[data-acao="fechar"]'); edu.wait_for_timeout(400)

    # Divisão padrão mudada em Configurações vale nos lançamentos novos (antes era ignorada).
    edu.evaluate('location.hash = "#/configuracoes"'); edu.wait_for_timeout(400)
    edu.fill('[data-campo="divisao"]', '60'); edu.dispatch_event('[data-campo="divisao"]', 'input')
    edu.click('[data-acao="salvar-config"]'); edu.wait_for_timeout(1500)
    edu.click('.barra .mais'); edu.wait_for_selector('[data-campo="valor"]')
    edu.click('[data-acao="dequem"][data-valor="Casal"]'); edu.wait_for_timeout(200)
    ok('60% do Eduardo' in edu.inner_text('#app'), 'Configurações: a divisão padrão de 60% passa a valer no lançamento novo')
    edu.click('[data-acao="fechar"]'); edu.wait_for_timeout(300)
    edu.evaluate('location.hash = "#/configuracoes"'); edu.wait_for_timeout(400)
    edu.fill('[data-campo="divisao"]', '50'); edu.dispatch_event('[data-campo="divisao"]', 'input')
    edu.click('[data-acao="salvar-config"]'); edu.wait_for_timeout(1500)
    cfg = teste('planilha')['abas']['configurações']
    ok(sum(1 for r in cfg if str(r[0]).lower().startswith('divisão padrão')) == 1, 'Configurações: salvar não cria linha repetida na planilha')

    # Atalho do ícone: #/novo abre o lançamento, e voltar cai no Início.
    edu.evaluate('location.hash = "#/novo"'); edu.wait_for_timeout(600)
    ok(edu.evaluate('location.hash') == '#/lancar' and edu.query_selector('[data-campo="valor"]') is not None, 'atalho do ícone: abre direto no valor')
    edu.evaluate('history.back()'); edu.wait_for_timeout(500)
    ok(edu.evaluate('location.hash') == '#/inicio', 'atalho do ícone: voltar cai no Início')
    cE.close()

    # Boas-vindas da Geovana, com a frase da planilha, uma vez só.
    cG, geo = celular(nav, 'Geovana')
    entrar(geo)
    geo.wait_for_selector('.boas-vindas', timeout=6000)
    texto = geo.inner_text('.boas-vindas').replace('\u00a0', ' ')
    ok('Bem-vinda, Geovana' in texto and FRASE in texto, 'boas-vindas: aparece para a Geovana com a frase do Eduardo')
    geo.wait_for_timeout(400)
    geo.screenshot(path=f'{SAIDA}/07-boas-vindas.png')
    geo.click('[data-acao="comecar"]'); geo.wait_for_timeout(500)
    geo.reload(); geo.wait_for_selector('.divida'); geo.wait_for_timeout(1500)
    ok(geo.query_selector('.boas-vindas') is None, 'boas-vindas: não volta a aparecer sozinha')
    geo.evaluate('location.hash = "#/mais"'); geo.wait_for_timeout(400)
    geo.click('[data-acao="boas-vindas"]'); geo.wait_for_selector('.boas-vindas')
    ok(True, 'boas-vindas: dá para ver de novo em Mais')
    cG.close()

    # Modo escuro: acompanha o celular.
    cD, esc = celular(nav, 'Eduardo', esquema='dark')
    entrar(esc)
    fundo = esc.evaluate('getComputedStyle(document.body).backgroundColor')
    papel, ceu = esc.eval_on_selector('.papel', 'e => getComputedStyle(e).backgroundColor'), esc.eval_on_selector('[aria-label="Saldo"]', 'e => getComputedStyle(e).backgroundImage')
    escuro = lambda cor: max(int(n) for n in re.findall(r'\d+', cor)[:3]) < 60
    ok(escuro(fundo) and escuro(papel) and escuro(ceu), f'modo escuro: fundo, papel e céu escuros ({fundo}, {papel}, {ceu[:40]})')
    esc.screenshot(path=f'{SAIDA}/08-escuro-inicio.png')
    esc.evaluate('location.hash = "#/contas"'); esc.wait_for_timeout(400); esc.screenshot(path=f'{SAIDA}/09-escuro-contas.png')
    esc.click('.barra .mais'); esc.wait_for_selector('[data-campo="valor"]'); esc.wait_for_timeout(300); esc.screenshot(path=f'{SAIDA}/10-escuro-lancar.png')
    esc.evaluate('location.hash = "#/lancamentos"'); esc.wait_for_timeout(400)
    esc.click('.item:has(.nome:text-is("Carrefour"))'); esc.wait_for_selector('.folha'); esc.wait_for_timeout(400)
    esc.screenshot(path=f'{SAIDA}/11-escuro-folha.png')
    cD.close()

    # Quem pediu menos movimento: a folha abre sem animação.
    cM, mov = celular(nav, 'Eduardo', movimento='reduce')
    entrar(mov)
    mov.evaluate('location.hash = "#/lancamentos"'); mov.wait_for_timeout(300)
    mov.click('.item:has(.nome:text-is("Carrefour"))'); mov.wait_for_selector('.folha')
    anim = mov.eval_on_selector('.folha', 'e => getComputedStyle(e).animationName')
    ok(anim == 'none', 'menos movimento: a folha abre sem animação')
    cM.close()
    nav.close()

print('\n'.join(resultados))
print('\n'.join(erros) if erros else 'sem erros na página')
