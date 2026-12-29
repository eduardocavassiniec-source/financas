# Conferência da segunda etapa, parte 1 (06/12): orçamento por dono e
# comparação com a média. Precisa do servidor local: node testes/servidor-local.js
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8787/index.html?script=http://localhost:8787/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada6'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
resultados, erros = [], []

def teste(api, corpo=None):
    req = urllib.request.Request('http://localhost:8787/__teste/' + api, data=json.dumps(corpo or {}).encode(), method='POST')
    return json.loads(urllib.request.urlopen(req).read())

def pedir(corpo):
    corpo = dict(corpo, chave=CHAVE, quem='Eduardo')
    req = urllib.request.Request('http://localhost:8787/exec', data=json.dumps(corpo).encode(), method='POST', headers={'Content-Type': 'text/plain;charset=utf-8'})
    return json.loads(urllib.request.urlopen(req).read())

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

def linhas(aba):
    a = teste('planilha')['abas'][aba]
    return [dict(zip(a[0], r)) for r in a[1:] if any(v not in ('', None) for v in r)]

def celular(nav, pessoa='Eduardo', largura=390, escuro=False):
    ctx = nav.new_context(viewport={'width': largura, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                          locale='pt-BR', timezone_id='America/Sao_Paulo', color_scheme='dark' if escuro else 'light')
    ctx.clock.set_fixed_time('2026-12-04T12:00:00Z')
    p = ctx.new_page()
    p.on('pageerror', lambda e: erros.append(f'{pessoa} erro: {e}'))
    p.on('console', lambda m: erros.append(f'{pessoa} console: {m.text}') if m.type == 'error' else None)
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

def ir(p, rota):
    p.evaluate(f"location.hash = '#/{rota}'"); p.wait_for_timeout(450)

def mes(p, delta):
    for _ in range(abs(delta)):
        p.click(f'[data-acao="mes"][data-delta="{1 if delta > 0 else -1}"]'); p.wait_for_timeout(250)

def abrir_categoria(p, nome):
    p.click(f'.cat-bloco[data-nome="{nome}"]'); p.wait_for_selector('[aria-label="Total da categoria"]'); p.wait_for_timeout(250)

def limite_na_folha(p, valor):
    p.wait_for_selector('.folha [data-folha="limite"]')
    p.fill('.folha [data-folha="limite"]', valor)
    p.click('.folha [data-acao="sim"]'); p.wait_for_timeout(1800)

def orcamentos_na_planilha():
    return sorted([(l['categoria'], l['dono'], l['limite mensal'], str(l['desde'])[:7], str(l['até'])[:7]) for l in linhas('orçamentos')])

teste('semear')
teste('script-antigo', {'ligado': False})
# Histórico de setembro a novembro, para a média: o ponto de partida vai para 01/09.
cfg = [l for l in linhas('configurações') if l['configuração'] == 'data do ponto de partida'][0]
hist = []
for i, (data, valor, cat, quem) in enumerate([('2026-09-10', 1500, 'Restaurante', 'Casal'), ('2026-10-10', 1800, 'Restaurante', 'Casal'),
                                              ('2026-11-10', 1650, 'Restaurante', 'Casal'), ('2026-10-15', 200, 'Lazer', 'Eduardo')]):
    pe = valor / 2 if quem == 'Casal' else valor
    hist.append({'aba': 'lancamentos', 'tipo': 'inserir', 'chave': f'LHIST000{i}', 'grupo': 'hist', 'dados': {
        'codigo': f'LHIST000{i}', 'data': data, 'tipo': 'despesa', 'nome': 'Histórico', 'categoria': cat, 'valor': valor,
        'conta': 'Inter Eduardo', 'destino': '', 'fatura': '', 'deQuem': quem, 'parteE': pe, 'parteG': valor - pe,
        'situacao': 'efetivado', 'parcela': '', 'compra': '', 'recorrencia': '', 'obs': ''}})
r = pedir({'acao': 'ler', 'grupos': {}})
# Desde o pacote 17 Alimentação tem previsão pela média, que é de outro roteiro (rodada22). Aqui o gasto fica numa categoria sem ela.
hist.append({'aba': 'categorias', 'tipo': 'inserir', 'chave': 'Restaurante', 'grupo': 'hist', 'dados': {'nome': 'Restaurante', 'tipo': 'despesa', 'ativa': 'sim'}})
hist += [{'aba': 'lancamentos', 'tipo': 'alterar', 'chave': l['codigo'], 'grupo': 'hist', 'fp': l['_fp'], 'dados': dict({k: v for k, v in l.items() if k[0] != '_'}, categoria='Restaurante')}
         for l in r['abas']['lancamentos']['linhas'] if l['categoria'] == 'Alimentação']
fp = [l for l in r['abas']['configuracoes']['linhas'] if l['chave'] == 'data do ponto de partida'][0]['_fp']
hist.append({'aba': 'configuracoes', 'tipo': 'alterar', 'chave': 'data do ponto de partida', 'grupo': 'hist', 'fp': fp,
             'dados': {'chave': 'data do ponto de partida', 'valor': '2026-09-01', 'explicacao': cfg['explicação']}})
r = pedir({'acao': 'gravar', 'ops': hist})
ok(r.get('ok') and r.get('aplicados') == ['hist'], 'histórico de set a nov gravado e ponto de partida em 01/09')

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    c, edu = celular(nav)

    # O total no Início; a média dos três meses completos anteriores, na tela da categoria.
    bloco = edu.inner_text('.cat-bloco[data-nome="Restaurante"]')
    ok('R$ 1.503,10' in bloco, f'Início: o total de Restaurante ({bloco!r})')
    abrir_categoria(edu, 'Compras')
    comp = edu.inner_text('[aria-label="Total da categoria"]')
    ok('sem gasto nos 3 meses anteriores' in comp, f'categoria sem gasto nos três meses anteriores diz isso ({comp!r})')
    edu.click('[data-acao="voltar"]'); edu.wait_for_timeout(500)
    ok(edu.query_selector('.orc-linha') is None, 'Início: sem orçamento ligado, sem faixa')
    edu.screenshot(path=f'{SAIDA}/01-inicio-sem-orcamento.png', full_page=True)

    # Tela da categoria, sem orçamento.
    abrir_categoria(edu, 'Restaurante')
    tela = edu.inner_text('.tela')
    ok('R$ 1.503,10' in tela and 'média dos 3 meses anteriores R$ 1.650,00, -9%' in tela, 'categoria: total do mês com a média')
    ok(len(edu.query_selector_all('[data-acao="ligar"]')) == 3, 'categoria: três orçamentos para ligar (dos dois, o seu e o da Geovana)')
    ok('Mercado do bairro' in edu.inner_text('[aria-label="Por nome"]'), 'categoria: o detalhe por nome')
    edu.screenshot(path=f'{SAIDA}/02-categoria-sem-orcamento.png', full_page=True)

    # Ligar o orçamento dos dois em dezembro.
    edu.click('[data-acao="ligar"][data-dono="Casal"]'); edu.wait_for_timeout(300)
    folha = edu.inner_text('.folha')
    ok('vale a partir de dez/2026' in folha and 'R$ 1.650,00' in folha, f'ligar: vale a partir do mês na tela, com a média de referência')
    edu.screenshot(path=f'{SAIDA}/03-folha-ligar.png')
    limite_na_folha(edu, '1.800,00')
    ok(orcamentos_na_planilha() == [('Restaurante', 'Casal', 1800, '2026-12', '')], f'planilha: uma linha de orçamento ({orcamentos_na_planilha()})')
    cartao = edu.inner_text('[aria-label="Orçamento dos dois"]')
    ok('R$ 1.456,20' in cartao and 'de R$ 1.800,00' in cartao and '80%' in cartao, f'categoria: o orçamento dos dois com o gasto dos dois ({cartao!r})')
    ok('Ficam fora R$ 46,90 da Geovana.' in cartao, 'categoria: o iFood da Geovana fica fora')
    ok('Faltam R$ 343,80 para o limite.' in cartao, 'categoria: quanto falta')
    edu.screenshot(path=f'{SAIDA}/04-categoria-com-orcamento.png', full_page=True)

    # Início: a linha do orçamento embaixo da categoria e o aviso.
    edu.click('[data-acao="voltar"]'); edu.wait_for_timeout(500)
    faixa = edu.query_selector('.cat-bloco[data-nome="Restaurante"] .orc-linha')
    ftxt = faixa.inner_text() if faixa else ''
    ok(faixa is not None and 'perto' in faixa.get_attribute('class') and ftxt == '80% do orçamento de R$ 1.800,00', f'Início: o orçamento dos dois em amarelo ({ftxt!r})')
    avisos = edu.inner_text('[aria-label="Avisos"]')
    ok('Restaurante já usou 80% do orçamento' in avisos, 'Início: aviso de 80%')
    edu.screenshot(path=f'{SAIDA}/05-inicio-com-orcamento.png', full_page=True)
    edu.click('.aviso:has-text("Restaurante já usou")'); edu.wait_for_timeout(500)
    ok('#/categoria/' in edu.url and 'Restaurante' in edu.inner_text('.topo-volta'), 'aviso de orçamento abre a categoria')

    # Mudar o limite a partir de janeiro, olhando janeiro.
    mes(edu, 1)
    edu.click('[data-acao="mudar-limite"][data-dono="Casal"]'); edu.wait_for_timeout(300)
    ok('vale a partir de jan/2027' in edu.inner_text('.folha') and 'R$ 1.800,00, como estava' in edu.inner_text('.folha'), 'mudar em janeiro: vale de jan/2027, antes fica o de antes')
    limite_na_folha(edu, '2.000,00')
    ok(orcamentos_na_planilha() == [('Restaurante', 'Casal', 1800, '2026-12', '2026-12'), ('Restaurante', 'Casal', 2000, '2027-01', '')],
       f'planilha: a linha antiga termina em dez e a nova começa em jan ({orcamentos_na_planilha()})')
    ok('de R$ 2.000,00' in edu.inner_text('[aria-label="Orçamento dos dois"]'), 'janeiro: limite de R$ 2.000,00')
    mes(edu, -1)
    ok('de R$ 1.800,00' in edu.inner_text('[aria-label="Orçamento dos dois"]'), 'dezembro continua com R$ 1.800,00')

    # Desligar a partir de fevereiro: janeiro fica como estava.
    mes(edu, 2)
    edu.click('[data-acao="desligar"][data-dono="Casal"]'); edu.wait_for_timeout(300)
    ok('A partir de fev/2027' in edu.inner_text('.folha'), 'desligar em fevereiro: vale de fev/2027')
    edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(1800)
    ok(orcamentos_na_planilha() == [('Restaurante', 'Casal', 1800, '2026-12', '2026-12'), ('Restaurante', 'Casal', 2000, '2027-01', '2027-01')],
       f'planilha: a linha de janeiro termina em jan ({orcamentos_na_planilha()})')
    ok(edu.query_selector('[aria-label="Orçamento dos dois"]') is None, 'fevereiro: sem orçamento dos dois')
    mes(edu, -1)
    ok(edu.query_selector('[aria-label="Orçamento dos dois"]') is not None, 'janeiro: o orçamento continua')
    ok('só em jan/2027' in edu.inner_text('[aria-label="Orçamento dos dois"]'), 'janeiro: o período diz que esse limite vale só em jan/2027')

    # Mês passado: a tela só mostra.
    mes(edu, -2)
    ok(edu.query_selector('[data-acao="ligar"]') is None and 'Mês passado' in edu.inner_text('.tela') and 'Nenhum orçamento valia em nov/2026' in edu.inner_text('.tela'),
       'novembro: sem botões, o passado fica como estava')
    edu.screenshot(path=f'{SAIDA}/06-categoria-mes-passado.png', full_page=True)
    mes(edu, 1)

    # Ligar o seu orçamento de Lazer, que ainda não teve gasto: pelo caminho de Mais, Categorias.
    ir(edu, 'categorias')
    edu.click('.item[data-nome="Lazer"]'); edu.wait_for_timeout(300)
    edu.click('.folha [data-acao="ver"]'); edu.wait_for_selector('[aria-label="Total da categoria"]'); edu.wait_for_timeout(300)
    ok('Lazer' in edu.inner_text('.topo-volta') and 'R$ 0,00' in edu.inner_text('[aria-label="Total da categoria"]'), 'Mais, Categorias, Lazer: abre a tela da categoria sem gasto')
    edu.click('[data-acao="ligar"][data-dono="Eduardo"]'); edu.wait_for_timeout(300)
    ok('Ligar o seu orçamento' in edu.inner_text('.folha'), 'ligar o seu orçamento')
    limite_na_folha(edu, '150,00')
    ir(edu, 'inicio')
    ok(edu.query_selector('.cat-bloco[data-nome="Lazer"]') is None, 'visão Casal: o seu orçamento de Lazer não aparece na lista')
    edu.click('[data-acao="visao"][data-valor="eu"]'); edu.wait_for_timeout(400)
    laz = edu.inner_text('.cat-bloco[data-nome="Lazer"]') if edu.query_selector('.cat-bloco[data-nome="Lazer"]') else ''
    ok('seu orçamento de R$ 150,00' in laz and 'R$ 0,00' in laz, f'visão Eu: Lazer aparece zerado com o seu orçamento ({laz!r})')
    ok(edu.query_selector('.cat-bloco[data-nome="Restaurante"] .orc-linha') is not None, 'visão Eu: o orçamento dos dois também aparece')
    edu.screenshot(path=f'{SAIDA}/07-inicio-eu.png', full_page=True)
    edu.click('[data-acao="visao"][data-valor="casal"]'); edu.wait_for_timeout(300)

    # Um gasto de Lazer do Eduardo passa do limite: aviso só no celular dele.
    r = pedir({'acao': 'gravar', 'ops': [{'aba': 'lancamentos', 'tipo': 'inserir', 'chave': 'LLAZER001', 'grupo': 'laz', 'dados': {
        'codigo': 'LLAZER001', 'data': '2026-12-04', 'tipo': 'despesa', 'nome': 'Show', 'categoria': 'Lazer', 'valor': 170,
        'conta': 'Nubank Eduardo', 'destino': '', 'fatura': '2027-01', 'deQuem': 'Eduardo', 'parteE': 170, 'parteG': 0,
        'situacao': 'efetivado', 'parcela': '', 'compra': '', 'recorrencia': '', 'obs': ''}}]})
    ir(edu, 'mais'); edu.click('[data-acao="atualizar"]'); edu.wait_for_timeout(1800); ir(edu, 'inicio')
    avisos = edu.inner_text('[aria-label="Avisos"]')
    ok('Lazer passou do seu orçamento em R$ 20,00' in avisos, 'Eduardo: aviso do seu orçamento de Lazer estourado')
    ok('Restaurante já usou 80% do orçamento' in avisos, 'Eduardo: o aviso dos dois continua')
    c.close()

    c, geo = celular(nav, 'Geovana', 360, escuro=True)
    avisos = geo.inner_text('[aria-label="Avisos"]') if geo.query_selector('[aria-label="Avisos"]') else ''
    ok('Restaurante já usou 80% do orçamento' in avisos and 'Lazer' not in avisos, 'Geovana: vê o aviso dos dois e não o do Eduardo')
    geo.screenshot(path=f'{SAIDA}/08-geovana-inicio-escuro.png', full_page=True)
    abrir_categoria(geo, 'Restaurante')
    tela = geo.inner_text('.tela')
    ok('Orçamento do Eduardo' in tela and 'Seu orçamento' in tela, 'Geovana: na tela da categoria, o seu e o do Eduardo')
    largura = geo.evaluate('[document.documentElement.scrollWidth, innerWidth]')
    ok(largura[0] <= largura[1], f'360: a tela da categoria não passa da largura ({largura})')
    geo.screenshot(path=f'{SAIDA}/09-geovana-categoria-escuro.png', full_page=True)
    c.close()

    # Script antigo: a tela avisa e não deixa ligar.
    teste('script-antigo', {'ligado': True})
    c, p = celular(nav, 'Eduardo')
    p.wait_for_timeout(500)
    ok(p.query_selector('.orc-linha') is None, 'script antigo: nenhuma linha de orçamento')
    abrir_categoria(p, 'Restaurante')
    ok(p.query_selector('[data-acao="ligar"]') is None and 'versão nova do script' in p.inner_text('.tela'), 'script antigo: a categoria avisa e não deixa ligar')
    p.screenshot(path=f'{SAIDA}/10-script-antigo.png', full_page=True)
    c.close()
    teste('script-antigo', {'ligado': False})

    # Cópia antiga guardada no celular, sem a aba de orçamentos: o app abre e completa.
    c, p = celular(nav, 'Eduardo')
    p.evaluate("""() => new Promise((ok, falha) => {
      const r = indexedDB.open('financas-casal', 1);
      r.onsuccess = () => {
        const db = r.result, tx = db.transaction('estado', 'readwrite'), s = tx.objectStore('estado');
        const g = s.get('estado');
        g.onsuccess = () => { const e = g.result; delete e.servidor.orcamentos; delete e.abasDoScript; s.put(e, 'estado'); };
        tx.oncomplete = () => { db.close(); ok(); };
        tx.onerror = () => falha(tx.error);
      };
    })""")
    p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(1500)
    ok(p.query_selector('.cat-bloco[data-nome="Restaurante"] .orc-linha') is not None, 'cópia antiga no celular: depois de atualizar, o orçamento aparece')

    # Orçamento com problema na planilha: fora das contas e na lista de problemas.
    r = pedir({'acao': 'gravar', 'ops': [{'aba': 'orcamentos', 'tipo': 'inserir', 'chave': 'OVIAGEM01', 'grupo': 'ruim', 'dados': {
        'codigo': 'OVIAGEM01', 'categoria': 'Viagem', 'dono': 'Casal', 'limite': 500, 'desde': '2026-12', 'ate': ''}}]})
    ir(p, 'mais'); p.click('[data-acao="atualizar"]'); p.wait_for_timeout(1800)
    ir(p, 'problemas')
    prob = p.inner_text('.tela')
    ok('Viagem dos dois' in prob and 'aba orçamentos' in prob and 'categoria "Viagem" que não existe' in prob, f'problemas: o orçamento com categoria que não existe aparece ({prob[-160:]!r})')
    p.screenshot(path=f'{SAIDA}/11-problemas.png')
    ir(p, 'categorias'); p.click('.item[data-nome="Salário"]'); p.wait_for_timeout(300)
    ok(p.query_selector('.folha [data-acao="ver"]') is None, 'Mais, Categorias: categoria de receita não tem "Ver gastos e orçamento"')
    p.evaluate("document.querySelector('.fundo-folha').click()"); p.wait_for_timeout(300)
    p.click('.item[data-nome="Lazer"]'); p.wait_for_timeout(400)
    p.screenshot(path=f'{SAIDA}/12-folha-categoria-mais.png')
    c.close()
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
