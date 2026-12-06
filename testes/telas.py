# Abre o app num navegador com tamanho de celular e tira fotos das telas.
# Precisa do servidor local rodando (node testes/servidor-local.js).
import sys, os, json, time
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8787/index.html?script=http://localhost:8787/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/telas'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
erros = []

def celular(navegador, pessoa, largura=390, altura=844):
    ctx = navegador.new_context(viewport={'width': largura, 'height': altura}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR', timezone_id='America/Sao_Paulo')
    # O app usa o relógio do celular: fica preso no mesmo dia do servidor local.
    ctx.clock.set_fixed_time(os.environ.get('HORA_FIXA', '2026-12-04T12:00:00Z'))
    p = ctx.new_page()
    p.on('console', lambda m: erros.append(f'{pessoa} console {m.type}: {m.text}') if m.type in ('error', 'warning') else None)
    p.on('pageerror', lambda e: erros.append(f'{pessoa} erro: {e}'))
    p.goto(BASE)
    p.wait_for_selector('.entrada-tela')
    p.click(f'[data-acao="pessoa"][data-valor="{pessoa}"]')
    p.fill('[data-campo="chave"]', CHAVE)
    p.click('[data-acao="entrar"]')
    p.wait_for_selector('.divida')
    p.wait_for_timeout(400)
    return p

def foto(p, nome, cheia=True):
    p.wait_for_timeout(250)
    p.screenshot(path=f'{SAIDA}/{nome}.png', full_page=cheia)

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    edu = celular(nav, 'Eduardo')
    foto(edu, '01-inicio')
    edu.click('.barra [data-rota="lancamentos"]'); edu.wait_for_selector('h1:text("Lançamentos")')
    foto(edu, '02-lancamentos')
    edu.click('.barra [data-rota="contas"]'); edu.wait_for_selector('h1:text("Contas e cartões")')
    foto(edu, '03-contas')
    edu.click('.barra [data-rota="mais"]'); edu.wait_for_selector('h1:text("Mais")')
    foto(edu, '04-mais')
    edu.click('.barra [data-rota="inicio"]'); edu.wait_for_selector('.divida')
    edu.click('.divida [data-rota="divida"]'); edu.wait_for_selector('h1:text("Quem deve a quem")')
    foto(edu, '05-divida')
    edu.go_back(); edu.wait_for_selector('.divida')
    # Novo lançamento: abre no valor, nome com sugestão, salva.
    edu.click('.barra .mais'); edu.wait_for_selector('[data-campo="valor"]')
    foco = edu.evaluate('document.activeElement && document.activeElement.dataset.campo')
    edu.keyboard.type('8990')
    edu.fill('[data-campo="nome"]', 'Far')
    edu.wait_for_timeout(200)
    foto(edu, '06-lancar-sugestao', cheia=False)
    edu.click('[data-acao="sugestao"]')
    foto(edu, '07-lancar-preenchido', cheia=False)
    edu.click('[data-acao="salvar"]')
    edu.wait_for_selector('.divida')
    edu.wait_for_timeout(900)
    foto(edu, '08-inicio-depois')
    print('foco no valor ao abrir:', foco)
    nav.close()

print('\n'.join(erros) if erros else 'sem erros no console')
