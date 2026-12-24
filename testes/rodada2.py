# Conferência da segunda rodada (06/12): VR em barra, receitas com o VR,
# desfazer depois de apagar, recorrência que entra sozinha e o caminho rápido.
# Precisa do servidor local: node testes/servidor-local.js
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8787/index.html?script=http://localhost:8787/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada2'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
resultados, erros = [], []

def teste(api, corpo=None):
    req = urllib.request.Request('http://localhost:8787/__teste/' + api, data=json.dumps(corpo or {}).encode(), method='POST')
    return json.loads(urllib.request.urlopen(req).read())

def linhas(aba):
    a = teste('planilha')['abas'][aba]
    cab = a[0]
    return [dict(zip(cab, r + [''] * (len(cab) - len(r)))) for r in a[1:] if any(v not in ('', None) for v in r)]

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

teste('semear')
with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR', timezone_id='America/Sao_Paulo')
    # O app usa o relógio do celular: fica preso no mesmo dia do servidor local.
    ctx.clock.set_fixed_time(os.environ.get('HORA_FIXA', '2026-12-04T12:00:00Z'))
    p = ctx.new_page()
    respostas = []
    p.on('pageerror', lambda e: erros.append(f'erro: {e}'))
    p.on('console', lambda m: erros.append(f'console: {m.text}') if m.type == 'error' else None)
    def guardar(r):
        if r.url.endswith('/exec') and r.request.method == 'POST':
            try: respostas.append(json.loads(r.request.post_data or '{}').get('acao') + ':' + ('rapida' if r.json().get('semMudanca') else 'completa'))
            except Exception: pass
    p.on('response', guardar)
    p.goto(BASE)
    p.wait_for_selector('.entrada-tela')
    p.click('[data-acao="pessoa"][data-valor="Eduardo"]')
    p.fill('[data-campo="chave"]', CHAVE)
    p.click('[data-acao="entrar"]')
    p.wait_for_selector('.divida')
    p.wait_for_timeout(1200)

    # VR em barra no Início, com o 100% e o usado em reais.
    saldo = ' '.join(p.inner_text('[aria-label="Saldo"]').split())
    vr = ' '.join(p.inner_text('[aria-label="VR"]').split())
    usados = p.eval_on_selector_all('[aria-label="VR"] .barra-vr', 'es => es.map(e => e.getAttribute("aria-label"))')
    ok('VR Eduardo R$' in vr and 'de R$ 900,00' in vr and len(usados) == 2 and all(re.fullmatch(r'\d+% usado', u) for u in usados), f'Início: VR em barra, com o que sobra, o total e a parte usada ({usados})')
    ok('devem fechar dezembro com R$' in saldo and 'Hoje há R$' in saldo, 'Início: o saldo do fim do mês em destaque, com o de hoje embaixo')
    p.screenshot(path=f'{SAIDA}/01-inicio.png', full_page=True)
    receitas = ' '.join(p.inner_text('[aria-label="Entrou e saiu"]').split())
    ok('de VR' in receitas, 'Resumo: receitas dizem quanto é crédito do VR -> ' + receitas[:120])

    # Contas: o VR também em barra.
    p.evaluate('location.hash = "#/contas"'); p.wait_for_timeout(400)
    contas = ' '.join(p.inner_text('[aria-label="VR"]').split())
    ok('VR Geovana R$' in contas and 'de R$ 900,00' in contas and len(p.query_selector_all('[aria-label="VR"] .barra-vr')) == 2, 'Contas: VR em barra')
    p.screenshot(path=f'{SAIDA}/02-contas.png', full_page=True)

    # Caminho rápido: atualizar sem nada novo não abre a planilha.
    respostas.clear()
    p.evaluate('import("./js/dados.js").then(d => d.sincronizar())'); p.wait_for_timeout(800)
    ok(respostas == ['ler:rapida'], 'atualizar sem nada novo usa o caminho rápido -> ' + str(respostas))
    teste('editar', {'aba': 'configurações', 'linha': 2, 'coluna': 'valor', 'valor': 55})
    respostas.clear()
    p.evaluate('import("./js/dados.js").then(d => d.sincronizar())'); p.wait_for_timeout(800)
    ok(respostas == ['ler:completa'], 'mudança feita à mão faz a leitura completa -> ' + str(respostas))
    teste('editar', {'aba': 'configurações', 'linha': 2, 'coluna': 'valor', 'valor': 50})
    p.evaluate('import("./js/dados.js").then(d => d.sincronizar())'); p.wait_for_timeout(800)

    # Apagar e desfazer.
    p.evaluate('location.hash = "#/lancamentos"'); p.wait_for_timeout(400)
    p.click('.item:has(.nome:text-is("Carrefour"))')
    p.wait_for_selector('.folha')
    p.click('.folha [data-acao="apagar-linha"]')
    p.wait_for_selector('.folha [data-acao="sim"]')
    p.click('.folha [data-acao="sim"]')
    p.wait_for_selector('.recado-acao')
    ok('Desfazer' in p.inner_text('.recado'), 'depois de apagar aparece o Desfazer')
    p.screenshot(path=f'{SAIDA}/03-desfazer.png')
    sumiu = p.query_selector('.item:has(.nome:text-is("Carrefour"))') is None
    p.click('.recado-acao'); p.wait_for_timeout(300)
    voltou = p.query_selector('.item:has(.nome:text-is("Carrefour"))') is not None
    ok(sumiu and voltou, 'Desfazer traz o lançamento de volta na hora')
    p.wait_for_function('() => !/Atualizando/.test(document.querySelector(".situacao")?.textContent || "x")', timeout=15000)
    p.wait_for_timeout(1500)
    car = [l for l in linhas('lançamentos') if l['nome'] == 'Carrefour']
    ok(len(car) == 1 and abs(car[0]['valor'] - 400) < 0.01, 'na planilha, o Carrefour continua uma vez só, com o mesmo valor')

    # Recorrência nova de VR: o "entra sozinha" já vem ligado.
    p.evaluate('location.hash = "#/recorrencia/nova"'); p.wait_for_timeout(400)
    p.click('[data-acao="tipo"][data-valor="receita"]')
    p.fill('[data-campo="nome"]', 'Crédito VR extra')
    p.fill('[data-campo="valor"]', '100,00')
    p.select_option('[data-campo="categoria"]', 'VR')
    p.select_option('[data-campo="conta"]', 'VR Eduardo')
    p.wait_for_timeout(300)
    chave = p.query_selector('[data-acao="automatica"]')
    ok(chave is not None and chave.get_attribute('aria-checked') == 'true', 'recorrência de VR: "entra sozinha" já vem ligado')
    ok(p.get_attribute('[data-acao="dequem"][data-valor="Eduardo"]', 'aria-pressed') == 'true', 'recorrência de VR: fica com o dono do VR, não com o casal')
    p.screenshot(path=f'{SAIDA}/04-recorrencia.png', full_page=True)
    p.click('[data-acao="salvar"]')
    p.wait_for_timeout(1500)
    rec = [l for l in linhas('recorrências') if l['nome'] == 'Crédito VR extra']
    ok(len(rec) == 1 and rec[0].get('entra sozinha') == 'sim', 'na planilha, a recorrência fica com "entra sozinha" = sim')
    # Receita nova lançada no app fica com o dono da conta.
    p.evaluate('location.hash = "#/inicio"'); p.wait_for_timeout(300)
    p.click('.barra .mais'); p.wait_for_selector('[data-campo="valor"]')
    p.click('[data-acao="tipo"][data-valor="receita"]'); p.wait_for_timeout(200)
    p.select_option('[data-campo="conta"]', 'Nubank Geovana'); p.wait_for_timeout(200)
    ok(p.get_attribute('[data-acao="dequem"][data-valor="Geovana"]', 'aria-pressed') == 'true', 'receita nova fica com o dono da conta')
    p.click('[data-acao="dequem"][data-valor="Casal"]')
    p.select_option('[data-campo="conta"]', 'Inter Eduardo'); p.wait_for_timeout(200)
    ok(p.get_attribute('[data-acao="dequem"][data-valor="Casal"]', 'aria-pressed') == 'true', 'depois que a pessoa escolhe, o app não muda o "de quem"')
    p.evaluate('history.back()'); p.wait_for_timeout(300)
    # Numa conta corrente com valor que varia, o interruptor some.
    p.evaluate('location.hash = "#/recorrencia/nova"'); p.wait_for_timeout(400)
    p.select_option('[data-campo="conta"]', 'Inter Eduardo')
    p.click('[data-acao="estimado"]'); p.wait_for_timeout(200)
    ok(p.query_selector('[data-acao="automatica"]') is None, 'com valor que varia, não dá para entrar sozinha')
    nav.close()

print('\n'.join(resultados))
print('\n'.join(erros) if erros else 'sem erros na página')
