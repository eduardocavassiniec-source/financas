# Conferência da quinta rodada (06/12): legenda das categorias, data na
# confirmação, sugestões de nome, confirmação antes de sair e de encerrar,
# conta em "falta pagar", filtros e mês em tela de 360, pagamento na folha da
# fatura, aviso de fatura que leva ao cartão e meses antes do ponto de partida.
# Precisa do servidor local: node testes/servidor-local.js
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8787/index.html?script=http://localhost:8787/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada5'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
resultados, erros = [], []

def teste(api, corpo=None):
    req = urllib.request.Request('http://localhost:8787/__teste/' + api, data=json.dumps(corpo or {}).encode(), method='POST')
    return json.loads(urllib.request.urlopen(req).read())

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

def centavos(t):
    m = re.search(r'R\$\s*(-?[\d.]+,\d{2})', t)
    return int(m.group(1).replace('.', '').replace(',', '')) if m else None

def linhas_da_planilha(aba):
    a = teste('planilha')['abas'][aba]
    return [dict(zip(a[0], r)) for r in a[1:]]

def celular(nav, pessoa='Eduardo', largura=390, escuro=False, hora='2026-12-04T12:00:00Z'):
    ctx = nav.new_context(viewport={'width': largura, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                          locale='pt-BR', timezone_id='America/Sao_Paulo', color_scheme='dark' if escuro else 'light')
    ctx.clock.set_fixed_time(hora)
    p = ctx.new_page()
    p.on('pageerror', lambda e: erros.append(f'{pessoa} erro: {e}'))
    p.on('console', lambda m: erros.append(f'{pessoa} console: {m.text}') if m.type == 'error' and 'INTERNET_DISCONNECTED' not in m.text else None)
    p.goto(BASE)
    p.wait_for_selector('.entrada-tela')
    p.click(f'[data-acao="pessoa"][data-valor="{pessoa}"]')
    p.fill('[data-campo="chave"]', CHAVE)
    p.click('[data-acao="entrar"]')
    p.wait_for_selector('.divida')
    p.wait_for_timeout(700)
    if p.query_selector('.boas-vindas'):
        p.click('[data-acao="comecar"]'); p.wait_for_timeout(400)
    return ctx, p

def fechar_folha(p):
    if p.query_selector('.fundo-folha'):
        p.evaluate("document.querySelector('.fundo-folha').click()"); p.wait_for_timeout(350)

def ir(p, rota):
    p.evaluate(f"location.hash = '#/{rota}'"); p.wait_for_timeout(450)

def saldo_hoje(p, conta):
    ir(p, 'contas')
    return centavos(p.inner_text(f'.conta[data-nome="{conta}"] .hoje'))

teste('semear')

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome')

    # 1. Legenda das categorias: só o que aparece nas barras do mês.
    c, edu = celular(nav)
    leg = edu.inner_text('[aria-label="Gastos por categoria"] .legenda-cat')
    ok('já saiu' in leg and 'ainda vai sair' in leg, f'dezembro: a legenda diz o que já saiu e o que ainda vai sair ({leg!r})')
    edu.screenshot(path=f'{SAIDA}/01-inicio-dez.png', full_page=True)
    edu.click('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(300)
    ok(edu.query_selector('[aria-label="Gastos por categoria"] .pr') is not None and edu.query_selector('.legenda-cat') is None, 'janeiro: só tem previsto, então as barras ficam sem legenda')
    edu.click('[data-acao="mes"][data-delta="-1"]'); edu.wait_for_timeout(300)

    # 5. Falta pagar e receber: a conta embaixo de cada um.
    salarios = [edu.inner_text(f'.falta:has-text("Salário"):has-text("{conta}") .meio') for conta in ('Inter Eduardo', 'Nubank Geovana')]
    ok(all('recebe amanhã' in s for s in salarios), 'falta receber: os dois salários dizem a conta e quando entram')
    luz = ' '.join(edu.inner_text('.falta:has-text("Luz") .meio').split())
    ok('dia 15 Luz' in luz and 'Nubank Geovana' in luz and 'estimado' in luz, f'falta pagar: a Luz diz a conta e que é estimada ({luz!r})')

    # 10. Mês antes do ponto de partida: a nota explica o vazio.
    ok(edu.query_selector('.nota-ponto') is None, 'dezembro: sem a nota do ponto de partida')
    edu.click('[data-acao="mes"][data-delta="-1"]'); edu.wait_for_timeout(300)
    nota = edu.inner_text('.nota-ponto') if edu.query_selector('.nota-ponto') else ''
    ok('01/12/2026' in nota, f'novembro: a nota diz que o app começa em 01/12/2026')
    edu.screenshot(path=f'{SAIDA}/02-inicio-nov.png', full_page=True)
    ir(edu, 'lancamentos')
    ok(edu.query_selector('.nota-ponto') is not None, 'novembro em Lançamentos: a nota aparece também')
    edu.click('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(300)
    ok(edu.query_selector('.nota-ponto') is None, 'dezembro em Lançamentos: sem a nota')

    # 3. Sugestões do nome: só despesa e receita.
    ir(edu, 'inicio')
    edu.click('.barra .mais'); edu.wait_for_timeout(400)
    sug = lambda: edu.eval_on_selector_all('[data-acao="sugestao"] span:first-child', 'xs => xs.map(x => x.innerText)')
    edu.fill('[data-campo="nome"]', 'pa'); edu.wait_for_timeout(250)
    ok('Ajuste do ponto de partida' not in sug(), f'sugestões para "pa": sem o ajuste ({sug()})')
    edu.fill('[data-campo="nome"]', 'Ac'); edu.wait_for_timeout(250)
    ok('Acerto (Pix)' not in sug(), f'sugestões para "Ac": sem o acerto ({sug()})')
    edu.fill('[data-campo="nome"]', 'Mer'); edu.wait_for_timeout(250)
    ok('Mercado do bairro' in sug(), 'sugestões para "Mer": o Mercado do bairro continua')
    edu.click('[data-acao="fechar"]'); edu.wait_for_timeout(400)

    # 2. Confirmar antes do vencimento: a data é a de hoje e o saldo de hoje cai.
    antes = saldo_hoje(edu, 'Inter Eduardo')
    ir(edu, 'inicio')
    edu.click('.falta:has-text("Aluguel") .meio'); edu.click('.folha [data-acao="confirmar"]'); edu.wait_for_timeout(300); edu.wait_for_selector('.folha [data-folha="data"]')
    folha = edu.inner_text('.folha')
    ok('Hoje, 04/12/2026' in folha and 'vence 10/12' in folha, 'confirmar o aluguel adiantado: a data vem como hoje, com o vencimento embaixo')
    edu.screenshot(path=f'{SAIDA}/03-confirmar-adiantado.png')
    edu.fill('.folha [data-folha="data"]', '2027-01-04'); edu.dispatch_event('.folha [data-folha="data"]', 'change'); edu.wait_for_timeout(200)
    edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(300)
    ok('dezembro de 2026' in edu.inner_text('.folha [data-folha="erro"]'), 'confirmar com data em janeiro: pede uma data de dezembro')
    edu.screenshot(path=f'{SAIDA}/04-confirmar-outro-mes.png')
    edu.fill('.folha [data-folha="data"]', '2026-12-04'); edu.dispatch_event('.folha [data-folha="data"]', 'change'); edu.wait_for_timeout(200)
    edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(2000)
    depois = saldo_hoje(edu, 'Inter Eduardo')
    ok(antes - depois == 250000, f'saldo de hoje da Inter cai R$ 2.500,00 na hora ({antes} para {depois})')
    alug = [l for l in linhas_da_planilha('lançamentos') if l['nome'] == 'Aluguel']
    ok(len(alug) == 1 and alug[0]['data'][:10] == '2026-12-04', f'na planilha, o aluguel fica com a data de hoje ({alug and alug[0]["data"]})')
    ir(edu, 'inicio')
    ok('Aluguel' not in edu.inner_text('[aria-label="Falta pagar e receber"]'), 'o aluguel sai de falta pagar')
    edu.click('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(300)
    ok('Aluguel' in edu.inner_text('[aria-label="Falta pagar e receber"]'), 'janeiro: o aluguel de janeiro continua previsto')
    edu.click('[data-acao="mes"][data-delta="-1"]'); edu.wait_for_timeout(300)

    # Confirmar o atrasado: a data continua a do vencimento.
    edu.click('.falta:has-text("Internet") .meio'); edu.click('.folha [data-acao="confirmar"]'); edu.wait_for_timeout(300); edu.wait_for_selector('.folha [data-folha="data"]')
    ok('01/12/2026' in edu.inner_text('.folha [data-folha="data-texto"]'), 'confirmar a Internet atrasada: a data fica 01/12')
    edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(2000)
    net = [l for l in linhas_da_planilha('lançamentos') if l['nome'] == 'Internet']
    ok(len(net) == 1 and net[0]['data'][:10] == '2026-12-01', f'na planilha, a Internet fica em 01/12 ({net and net[0]["data"]})')

    # 9. As faturas do mês ficam em falta pagar: tocar abre a fatura, sem repetir nos avisos.
    ir(edu, 'inicio')
    ok(edu.query_selector('.aviso:has-text("Fatura")') is None, 'falta pagar: a fatura que está na lista não se repete nos avisos')
    edu.click('.falta:has-text("Fatura C6 Geovana") .meio'); edu.wait_for_selector('.folha')
    folha = edu.inner_text('.folha')
    ok('C6 Geovana' in folha and 'R$ 860,40' in folha, f'falta pagar: tocar na fatura do C6 abre o que tem nela ({folha[:60]!r})')
    fechar_folha(edu)
    # A que fecha em poucos dias e só vence no mês que vem é aviso, e leva ao cartão, na fatura dela.
    c2, dep = celular(nav, hora='2026-12-26T12:00:00Z')
    dep.click('.aviso:has-text("Fatura Nubank Eduardo fecha em 2 dias")'); dep.wait_for_timeout(700)
    sec = 'section[aria-label="Nubank Eduardo"]'
    topo = dep.eval_on_selector(sec, 'e => e.getBoundingClientRect().top')
    ok('#/contas' in dep.url and dep.evaluate('window.scrollY') > 0 and 0 <= topo <= 40, f'aviso da fatura do Nubank: abre Contas com o cartão no topo da tela ({topo:.0f})')
    ok('Fatura de jan' in dep.inner_text(sec), 'aviso da fatura do Nubank: mostra a fatura que fecha, a de janeiro')
    dep.screenshot(path=f'{SAIDA}/05-aviso-leva-ao-cartao.png')
    c2.close()

    # 8. Pagamento na folha da fatura abre como lançamento.
    ir(edu, 'contas')
    edu.click(f'{sec} [data-acao="pagar"]'); edu.wait_for_selector('.folha [data-acao="sim"]')
    edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(2000)
    # Paga, a tela passa para a de janeiro: a de dezembro fica na seta.
    ok('Fatura de janeiro' in edu.inner_text(sec), 'paga a de dezembro, o cartão passa para a de janeiro')
    edu.click(f'{sec} [aria-label="Fatura anterior"]'); edu.wait_for_timeout(300)
    edu.click(f'{sec} [data-acao="ver-fatura"]'); edu.wait_for_selector('.folha')
    pag = edu.query_selector('.folha button.item:has-text("Pagamento")')
    ok(pag is not None, 'folha da fatura: o pagamento é um botão')
    edu.screenshot(path=f'{SAIDA}/06-fatura-com-pagamento.png')
    if pag:
        pag.click(); edu.wait_for_timeout(500)
        f = edu.inner_text('.folha')
        ok('Pagamento da fatura' in f and 'Editar' in f and 'Apagar' in f, 'tocar no pagamento abre com Editar e Apagar')
    fechar_folha(edu)

    # 4. Encerrar hoje pergunta antes.
    rec = next(l for l in linhas_da_planilha('recorrências') if l['nome'] == 'Spotify')
    ir(edu, 'recorrencia/' + rec['código']); edu.wait_for_timeout(300)
    edu.click('[data-acao="encerrar"]'); edu.wait_for_timeout(400)
    ok('Encerrar Spotify hoje?' in edu.inner_text('.folha'), 'encerrar hoje: pergunta antes')
    edu.screenshot(path=f'{SAIDA}/07-encerrar.png')
    edu.click('.folha [data-acao="fechar-folha"]'); edu.wait_for_timeout(400)
    rec = next(l for l in linhas_da_planilha('recorrências') if l['nome'] == 'Spotify')
    ok(not rec['fim'], 'encerrar hoje, Cancelar: a recorrência continua sem fim')
    edu.click('[data-acao="encerrar"]'); edu.wait_for_timeout(400)
    edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(2000)
    rec = next(l for l in linhas_da_planilha('recorrências') if l['nome'] == 'Spotify')
    ok(str(rec['fim'])[:10] == '2026-12-04', f'encerrar hoje, Encerrar: o fim fica hoje ({rec["fim"]})')

    # Sair deste celular: pergunta antes e avisa do que não foi salvo.
    ir(edu, 'configuracoes'); edu.click('[data-acao="sair"]'); edu.wait_for_timeout(400)
    ok('Sair deste celular?' in edu.inner_text('.folha') and edu.query_selector('.folha .faixa-erro') is None, 'sair: pergunta antes, sem aviso quando está tudo salvo')
    edu.click('.folha [data-acao="fechar-folha"]'); edu.wait_for_timeout(400)
    ok(edu.query_selector('.entrada-tela') is None, 'sair, Cancelar: continua dentro do app')
    c.set_offline(True)
    ir(edu, 'inicio'); edu.click('.barra .mais')
    edu.wait_for_selector('[data-campo="valor"]')
    edu.keyboard.type('1500'); edu.fill('[data-campo="nome"]', 'Padaria'); edu.click('.cat-op[data-nome="Alimentação"]')
    edu.click('[data-acao="salvar"]'); edu.wait_for_timeout(1200)
    ir(edu, 'configuracoes'); edu.click('[data-acao="sair"]'); edu.wait_for_timeout(400)
    aviso = edu.inner_text('.folha .faixa-erro') if edu.query_selector('.folha .faixa-erro') else ''
    ok('1 mudança ainda não chegou' in aviso, f'sair sem internet: avisa da mudança que não chegou ({aviso!r})')
    edu.screenshot(path=f'{SAIDA}/08-sair-com-pendente.png')
    edu.click('.folha [data-acao="fechar-folha"]'); edu.wait_for_timeout(300)
    c.set_offline(False)
    edu.evaluate("window.dispatchEvent(new Event('online'))"); edu.wait_for_timeout(2500)
    ir(edu, 'configuracoes'); edu.click('[data-acao="sair"]'); edu.wait_for_timeout(400)
    ok(edu.query_selector('.folha .faixa-erro') is None, 'de volta a internet: salvou e o aviso some')
    edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(800)
    ok(edu.query_selector('.entrada-tela') is not None, 'sair, Sair: volta para a tela de entrada')
    c.close()

    # 6 e 7. Tela de 360: as abas, a busca e o Filtrar cabem e o mês não corta.
    for larg in (360, 375):
        c, p = celular(nav, 'Geovana', larg, escuro=(larg == 360))
        cortados = []
        p.click('[data-acao="mes"][data-delta="-1"]'); p.wait_for_timeout(100)
        for _ in range(13):
            t = p.eval_on_selector('.mes-visao .mes-nav p', 'e => [e.innerText, e.scrollWidth > e.clientWidth]')
            if t[1]: cortados.append(t[0])
            p.click('[data-acao="mes"][data-delta="1"]'); p.wait_for_timeout(60)
        ok(not cortados, f'{larg}: nenhum mês cortado ao lado de Casal e Eu ({cortados or "nenhum"})')
        ir(p, 'lancamentos')
        fim = p.eval_on_selector_all('.quais button, .procura > *', 'cs => Math.max(...cs.map(c => c.getBoundingClientRect().right))')
        ok(fim <= larg, f'{larg}: as abas, a busca e o Filtrar cabem na tela (o último termina em {fim:.0f})')
        cortadas = p.eval_on_selector_all('.quais strong, .quais span', 'cs => cs.filter(c => c.scrollWidth > c.parentElement.clientWidth).length')
        ok(cortadas == 0, f'{larg}: nenhuma aba corta o seu número')
        p.click('[data-acao="filtrar"]'); p.wait_for_timeout(300)
        ok('Conta ou cartão' in p.inner_text('.folha') and p.query_selector('.folha .chip[data-chave="conta"][data-valor="C6 Geovana"]') is not None, f'{larg}: a folha do filtro tem "Conta ou cartão"')
        fechar_folha(p)
        p.screenshot(path=f'{SAIDA}/09-lancamentos-{larg}.png')
        ir(p, 'inicio'); p.click('[data-acao="mes"][data-delta="-1"]'); p.wait_for_timeout(300)
        p.screenshot(path=f'{SAIDA}/10-inicio-nov-{larg}.png')
        c.close()
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
