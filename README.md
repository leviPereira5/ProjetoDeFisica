# Física em Movimento

Site estático com três simuladores interativos de Física (trabalho da Universidade Lusófona):

| Tópico | Página | Lei física |
|---|---|---|
| 1. Saltos de parkour entre edifícios | `parkour.html` | Lançamento de projétil (sem resistência do ar) |
| 2. Drones: como conseguem ficar parados | `drone.html` | Equilíbrio de forças, 2.ª lei de Newton, método de Euler |
| 3. Colisão entre dois carros num videojogo | `colisao.html` | Conservação do momento linear + coeficiente de restituição |

Cada página tem o simulador no topo e, por baixo, os separadores **Simulador** (a física por trás e as equações), **Contas passo a passo**, **Fluxograma** (com pseudo-código), **Validação** (3 casos calculados pelas próprias funções) e **Desafio** (modo jogo).

HTML + CSS + JavaScript puro, com animações em Canvas 2D. Não tem frameworks nem passo de build. As fórmulas usam KaTeX (por CDN). Os fluxogramas são SVG desenhado pelo próprio código (`desenharFluxograma` em `js/common/ui.js`), sem bibliotecas.

---

## Estrutura

```
index.html            página inicial
parkour.html          tópico 1
drone.html            tópico 2
colisao.html          tópico 3
css/style.css         todos os estilos (variáveis em :root)
js/common/ui.js       utilitários de interface (canvas retina, controlos, separadores, KaTeX, fluxogramas em SVG)
js/physics/*.js       física pura, sem DOM: é o que os testes verificam
js/sims/*.js          animação e interface de cada página
tests/*.test.js       testes automáticos (node --test)
vercel.json           URLs limpas (/parkour em vez de /parkour.html)
```

## Correr localmente

O site usa módulos JavaScript (`type="module"`), por isso **não funciona se abrires o ficheiro com duplo clique** (`file://`). É preciso um servidor local:

```bash
npx serve .
```

Depois abre o endereço que aparecer no terminal (normalmente <http://localhost:3000>).

> É preciso ter o [Node.js](https://nodejs.org) instalado (versão 18 ou mais recente).
> Os tipos de letra e o KaTeX vêm da internet. Sem ligação, o site funciona na mesma, mas as fórmulas aparecem como texto. Os fluxogramas funcionam sempre, mesmo sem internet.

## Testes

```bash
node --test
```

São 47 testes às funções de física, entre eles:

- **Drone:** m = 1,2 kg → T_pairar = 2,943 N por rotor; o método de Euler deixa o drone exatamente parado com ω = ω_pairar; velocidade terminal; chão e teto.
- **Colisão:** 1000 kg a +20 m/s contra 1500 kg a −10 m/s com e = 0 → os dois a +2 m/s; massas iguais com e = 1 trocam de velocidades; o momento conserva-se sempre; a energia nunca aumenta com e ≤ 1; "não há choque" quando v₁ ≤ v₂; o *game loop* deteta o choque no mesmo instante que a fórmula t = d/(v₁ − v₂).
- **Parkour:** com θ = 0 e h₁ = h₂ o salto **nunca** chega; conservação da energia (v² = v₀² + 2g·Δh); casos-limite (v₀ = 0, ângulo 0).
- Os 3 exemplos de validação de cada página dão o resultado que a tabela anuncia.

## Pôr online (Vercel)

### Opção B (recomendada): ligar o repositório
1. Entra em <https://vercel.com> com a conta do GitHub.
2. **Add New… → Project** e importa `leviPereira5/ProjetoDeFisica`.
3. Deixa tudo como está: *Framework Preset* = **Other**, sem *Build Command* e com *Output Directory* vazio (é um site estático).
4. Carrega em **Deploy**.

A partir daí, **cada `git push` para `main` faz um novo deploy automaticamente**.

### Opção A: pela linha de comandos
Na pasta do projeto:

```bash
npx vercel          # primeiro deploy (cria um link de pré-visualização)
npx vercel --prod   # publica no link final
```

O `vercel.json` liga as URLs limpas, por isso `/parkour`, `/drone` e `/colisao` funcionam sem `.html`.

## Personalizar

- **Nomes do grupo:** em `index.html`, procura o comentário `EDITAR AQUI`.
- **Fluxogramas:** cada `js/sims/*.js` tem uma constante `FLUXOGRAMA` com os nós (texto, linha e coluna) e as setas. O desenho e a arrumação são automáticos.
- **Valores por defeito e exemplos de validação:** estão no fim de cada ficheiro em `js/physics/` (`EXEMPLOS`). O 1.º exemplo é o valor por defeito do simulador. Se mudares os valores, corre `node --test` para confirmar que a explicação continua certa.
- **Constantes:** `G = 9,81 m/s²` em todos os módulos. No drone, `K = 4,6×10⁻⁶ N·s²` (aproximação para um drone pequeno), `B = 0,5 N·s/m` e `OMEGA_MAX = 2000 rad/s`. Na colisão, o comprimento dos carros é 4,5 m e μ = 0,7.
- **Cores e tamanhos:** todas as variáveis estão em `:root`, no início de `css/style.css`. Cada tópico tem a sua cor: `--c-parkour`, `--c-drone` e `--c-colisao`.

## Acessibilidade e "reduzir movimento"

Se o sistema tiver a opção *reduzir movimento* ligada (no Windows: Definições → Acessibilidade → Efeitos visuais → Efeitos de animação desligados), o site desliga as transições, as mini-animações da página inicial e os efeitos decorativos (faíscas, tremor, estrias de vento). **As animações dos simuladores correm na mesma**, porque são o próprio conteúdo e só começam quando se carrega em *Simular*.

## Dicas para a apresentação

- Em cada tópico, o separador **Fluxograma** tem a versão para desenhar no quadro e o pseudo-código ao lado.
- O separador **Contas passo a passo** mostra as fórmulas primeiro em símbolos e depois com os números da última simulação.
- Num projetor, usa o zoom do browser (Ctrl + / Ctrl −) se for preciso. O layout adapta-se.
