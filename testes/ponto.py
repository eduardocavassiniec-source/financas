# Ponto de partida pelo passo a passo, numa planilha vazia.
# Precisa do servidor local vazio: VAZIO=1 PORTA=8788 node testes/servidor-local.js
import sys, os, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8788')
BASE = f'http://localhost:{PORTA}/index.html?script=http://localhost:{PORTA}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/ponto'
os.makedirs(SAIDA, exist_ok=True)
resultados, erros = [], []

def ok(cond, texto): resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

def esperar(p):
    p.wait_for_function('() => !document.querySelector(".situacao.atencao") && !/Atualizando/.test(document.querySelector(".situacao")?.textContent || "x")', timeout=15000)
    p.wait_for_timeout(300)

def campo(p, nome, valor):
    p.fill(f'[data-campo="{nome}"]', valor)

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR', timezone_id='America/Sao_Paulo')
    # O app usa o relógio do celular: fica preso no mesmo dia do servidor local.
    ctx.clock.set_fixed_time(os.environ.get('HORA_FIXA', '2026-12-04T12:00:00Z'))
    p = ctx.new_page()
    p.on('pageerror', lambda e: erros.append(f'erro: {e}'))
    p.goto(BASE)
    p.click('[data-acao="pessoa"][data-valor="Eduardo"]')
    campo(p, 'chave', 'chave de teste local')
    p.click('[data-acao="entrar"]')
    p.wait_for_selector('.divida')
    ok('Falta o ponto de partida' in p.inner_text('#app'), 'planilha vazia: o Início chama para o ponto de partida')
    p.screenshot(path=f'{SAIDA}/01-inicio-vazio.png')
    p.click('[data-rota="ponto"]')
    p.wait_for_selector('.etapas')
    p.fill('[data-campo="data"]', '2026-12-04'); p.dispatch_event('[data-campo="data"]', 'change')
    p.click('[data-acao="proxima"]')
    # Contas
    for nome, tipo, dono, saldo in [('Inter Eduardo', 'conta corrente', 'Eduardo', '7.020,10'), ('Nubank Geovana', 'conta corrente', 'Geovana', '4212,40'), ('VR Eduardo', 'VR', 'Eduardo', '336,90')]:
        campo(p, 'nome', nome)
        p.click(f'[data-acao="escolha"][data-campo="tipo"][data-valor="{tipo}"]')
        p.click(f'[data-acao="escolha"][data-campo="dono"][data-valor="{dono}"]')
        campo(p, 'saldo', saldo)
        p.click('[data-acao="add-conta"]')
        p.wait_for_timeout(150)
    p.screenshot(path=f'{SAIDA}/02-contas.png', full_page=True)
    p.click('[data-acao="proxima"]')
    # Cartões
    for nome, dono, limite, fe, ve, conta in [('Nubank Eduardo', 'Eduardo', '12.000,00', '28', '5', 'Inter Eduardo'), ('C6 Geovana', 'Geovana', '6.000,00', '5', '12', 'Nubank Geovana')]:
        campo(p, 'nome', nome)
        p.click(f'[data-acao="escolha"][data-campo="dono"][data-valor="{dono}"]')
        campo(p, 'limite', limite); campo(p, 'fechamento', fe); campo(p, 'vencimento', ve)
        p.select_option('[data-campo="contaPaga"]', conta); p.dispatch_event('[data-campo="contaPaga"]', 'change')
        p.click('[data-acao="add-cartao"]')
        p.wait_for_timeout(150)
    p.click('[data-acao="proxima"]')
    # Parcelada antiga: TV de outubro, 10x.
    campo(p, 'nome', 'TV')
    p.select_option('[data-campo="categoria"]', 'Compras'); p.dispatch_event('[data-campo="categoria"]', 'change')
    p.select_option('[data-campo="cartao"]', 'Nubank Eduardo'); p.dispatch_event('[data-campo="cartao"]', 'change')
    p.fill('[data-campo="dataCompra"]', '2026-10-20'); p.dispatch_event('[data-campo="dataCompra"]', 'change')
    campo(p, 'total', '3.000,00'); campo(p, 'n', '10')
    p.click('[data-acao="add-parcelada"]')
    p.wait_for_timeout(200)
    ok('2 antes da troca' in p.inner_text('#app'), 'parcelada: as 2 parcelas de antes da troca ficam marcadas')
    p.screenshot(path=f'{SAIDA}/03-parceladas.png', full_page=True)
    p.click('[data-acao="proxima"]')
    p.click('[data-acao="proxima"]')
    # Faturas em aberto
    esperar(p)
    p.screenshot(path=f'{SAIDA}/04-faturas.png', full_page=True)
    texto = p.inner_text('#app')
    ok('Nubank Eduardo, fatura de dez/2026' in texto and 'Nubank Eduardo, fatura de jan/2027' in texto and 'C6 Geovana, fatura de dez/2026' in texto, 'faturas da troca: dez e jan do Nubank, dez do C6')
    p.fill('[data-campo="fat|Nubank Eduardo|2026-12"]', '1840,20'); p.click('[data-acao="ajustar"][data-chave="Nubank Eduardo|2026-12"]'); p.wait_for_timeout(200)
    p.fill('[data-campo="fat|Nubank Eduardo|2027-01"]', '1.100,00'); p.click('[data-acao="ajustar"][data-chave="Nubank Eduardo|2027-01"]'); p.wait_for_timeout(200)
    p.fill('[data-campo="fat|C6 Geovana|2026-12"]', '860,40'); p.click('[data-acao="ajustar"][data-chave="C6 Geovana|2026-12"]'); p.wait_for_timeout(200)
    p.click('[data-acao="proxima"]')
    # Dívida
    p.click('[data-acao="escolha"][data-campo="quemDeve"][data-valor="Geovana"]')
    campo(p, 'divida', '626,25')
    p.click('[data-acao="gravar-divida"]')
    esperar(p)
    p.screenshot(path=f'{SAIDA}/05-pronto.png', full_page=True)
    p.click('[data-acao="fim"]')
    p.wait_for_selector('.divida')
    esperar(p)
    ok(p.inner_text('.divida .valor') == 'R$ 626,25', 'dívida de partida: R$ 626,25')
    p.evaluate('location.hash = "#/contas"'); p.wait_for_timeout(300)
    nub = p.inner_text('section[aria-label="Nubank Eduardo"]')
    c6 = p.inner_text('section[aria-label="C6 Geovana"]')
    p.screenshot(path=f'{SAIDA}/06-contas.png', full_page=True)
    ok('R$ 1.840,20' in nub and 'fechada' in nub, 'Nubank: fatura de dez/2026 fechada com o total do banco')
    ok('jan/2027' in nub and 'R$ 1.100,00' in nub, 'Nubank: fatura aberta de jan/2027 bate com o banco (R$ 1.100), sem contar a parcela duas vezes')
    ok('R$ 6.959,80' in nub, 'Nubank: limite desconta faturas abertas e as 7 parcelas futuras (R$ 6.959,80)')
    ok('R$ 860,40' in c6, 'C6: fatura aberta de dez/2026 com o total do banco')
    contas = p.inner_text('section[aria-label="Contas"]')
    ok('R$ 7.020,10' in contas and 'R$ 4.212,40' in contas, 'contas: saldos de partida')
    p.evaluate('location.hash = "#/inicio"'); p.wait_for_timeout(300)
    gastos, saiu = (' '.join(p.inner_text(f'section[aria-label="{s}"]').split()) for s in ('Gastos por categoria', 'Entrou e saiu'))
    ok('Gastos do mês R$ 300,00' in gastos and 'Saiu R$ 300,00' in saiu, f'gastos de dezembro: só a parcela de 20/12 conta, os ajustes não ({saiu!r})')
    nav.close()

print('\n'.join(resultados))
print('\n'.join(erros) if erros else 'sem erros na página')
