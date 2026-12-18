# Avaliação de movimento — app

App para fisioterapeutas avaliarem o movimento com a câmera ou com vídeos. Ele mostra o esqueleto e os
ângulos em tempo real, registra os testes medidos (fita, cronômetro, dinamômetro) e gera laudo,
devolutiva, evolução e baterias de critérios de retorno, com as referências científicas de cada teste.
Tem também a **avaliação livre** (qualquer movimento, em qualquer posição: o app reconhece a posição e o
movimento, desenha o goniômetro na articulação, mede a amplitude e compara com a referência e com o outro
lado, além dos ângulos de todas as articulações), **punho e dedos** com o modelo da mão de 21 pontos (cada
articulação de cada dedo e o movimento ativo total), um **goniômetro** manual e a **comparação de dois vídeos**.
Na **avaliação por condição clínica**, o profissional escolhe a região e a condição (por exemplo, ombro →
dor subacromial) e o app guia os testes clínicos, funcionais e físicos (amplitude e força, digitada ou lida do
PDF do dinamômetro) e os questionários, juntando tudo num laudo com recomendações.
Funciona no navegador do celular, do tablet ou do computador, também sem internet. Cada profissional
entra com e-mail e senha, depois que o administrador libera o acesso. Os dados ficam no aparelho e na nuvem
da conta (Supabase, servidor em São Paulo), sincronizados entre os aparelhos do mesmo profissional.

## 1. Como colocar no ar

O navegador só libera a câmera em página segura (https) ou no próprio computador (localhost). Por isso,
abrir o `index.html` com dois cliques **não funciona**. Escolha uma das opções:

**A. Netlify Drop (a mais simples, grátis)**
1. Descompacte o zip.
2. Abra https://app.netlify.com/drop e arraste a pasta `app-avaliacao-de-movimento` inteira.
3. Em menos de um minuto sai um endereço https (algo como `https://nome.netlify.app`). Entre com uma
   conta grátis para o site ficar permanente e para trocar o nome.

**B. GitHub Pages (grátis, bom para atualizar depois)**
1. Crie um repositório no GitHub. No plano grátis ele precisa ser público, mas só o código fica lá:
   nenhum dado de paciente vai para o GitHub.
2. Use *Add file → Upload files* e arraste **o conteúdo** da pasta (o `index.html` precisa ficar na raiz).
3. Em *Settings → Pages*, escolha *Deploy from a branch*, depois `main` e `/ (root)`, e salve.
4. Em cerca de 1 minuto o app abre em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

**C. Só no computador, sem publicar**
Com o Python 3 instalado, abra o terminal dentro da pasta do app e rode:
`python3 -m http.server 8000` (no Windows: `py -m http.server 8000`).
Depois abra http://localhost:8000. A câmera funciona nesse computador. Para usar no celular, use A ou B.

O login e a nuvem usam o projeto Supabase indicado em `js/nuvem.js`. Num endereço novo, o login funciona
direto; só o link de "esqueci a senha" precisa que o endereço esteja em *Authentication → URL
Configuration* no painel do Supabase.

## 2. Instalar no celular ou tablet

- **Android (Chrome):** menu ⋮ → *Instalar app* ou *Adicionar à tela inicial*.
- **iPhone e iPad (Safari):** botão Compartilhar → *Adicionar à Tela de Início*. Use sempre pelo ícone:
  o Safari pode apagar os dados de sites não instalados que ficam 7 dias sem uso.
- Depois da primeira visita o app abre sem internet. Os modelos de pose (cerca de 15 MB) e o da mão
  (cerca de 8 MB) são guardados na primeira vez que são usados. Por isso, com internet, abra a câmera e
  analise um vídeo uma vez, na avaliação do corpo e em *Punho e dedos*.

## 3. Contas e acesso

- **Criar conta:** na tela *Entrar*, toque em *Criar conta* (nome, registro opcional, e-mail e senha de
  pelo menos 8 caracteres). A pessoa fica em *Aguardando liberação* até o administrador liberar.
- **Administrador:** a primeira conta digita o código de administrador em *Sou o administrador*, na tela
  de espera. O código vale uma vez só; depois disso a opção some.
- **Acessos** (menu, só para administradores): *Liberar* ou *Recusar* quem se cadastrou (recusar apaga o
  cadastro novo), *Senha temporária*, *Tornar administrador* e *Tirar acesso* (a conta e os dados ficam
  guardados; *Liberar de novo* devolve o acesso). A lista se atualiza sozinha. O administrador não vê os
  pacientes dos outros.
- **Esqueci a senha:** o profissional pede ao administrador uma senha temporária, entra com ela e troca
  em *Ajustes → Conta → Trocar a senha*. O administrador pode receber um link por e-mail (vem em inglês,
  "Reset your password").
- **Sair:** *Ajustes → Conta → Sair*. Num aparelho que não é seu, escolha apagar a cópia dos dados dele.
- **Dados de antes do login:** se o aparelho tinha pacientes da versão sem login, o início oferece
  *Levar para a minha conta* (também em *Ajustes → Conta*).

## 4. Primeiros passos

1. **Ajustes:** o nome e o registro do cadastro já vêm preenchidos; complete clínica e nome do método.
   Esses dados aparecem na assinatura e na faixa dos documentos e valem em todos os seus aparelhos.
2. **Pacientes → "Ver um exemplo pronto":** cria a *Paciente exemplo*, com dados sintéticos de
   pós-operatório de LCA. São duas sessões, com step down, drop jump, corrida na esteira filmada de lado,
   hop tests, Y-Balance, força e a bateria de retorno ao esporte. É o jeito mais rápido de conhecer o laudo,
   a devolutiva, a evolução e a bateria. Pode apagar depois.
3. **Cadastrar paciente:** registre o consentimento para vídeo e imagens.
4. **Avaliar:** escolha o teste. Depois, *Abrir a câmera* (esqueleto, ângulos e contagem de
   repetições ao vivo; grava e analisa) ou envie um vídeo e toque em *Analisar o vídeo*.
   - Testes em vídeo: step down / agachamento unipodal, saltos verticais (CMJ, squat jump, drop jump,
     unipodal), hop tests, Y-Balance, lunge test, elevação do calcanhar, corrida, marcha, elevação dos
     braços (discinesia escapular) e CKCUEST.
   - Testes medidos: hop tests, Y-Balance (membros inferiores e superiores), lunge, elevação do
     calcanhar, CKCUEST, arremessos (SSPT/SMBT), ASH, GIRD e força com dinamômetro ou isocinético.
5. **Avaliação por condição clínica** (botão *Avaliação por condição* na página do paciente, ou o cartão
   no alto de *Avaliar*): escolha a **região** (por enquanto, o ombro) e a **condição**: *dor subacromial
   (bursite, impacto)*, *luxação ou instabilidade anterior* ou *pós-operatório de reparo do manguito
   rotador*. Informe a data, o lado e, no pós-operatório, a data da cirurgia (o app mostra as semanas e a
   fase da reabilitação). A avaliação abre em abas, que podem ser feitas em qualquer ordem e em mais de um dia:
   - *Testes clínicos:* cada teste com *como fazer* e *quando é positivo*. Marque positivo, negativo ou não
     feito (toque de novo para desmarcar). Os **clusters** são calculados na hora, com a sensibilidade, a
     especificidade e a probabilidade de cada combinação (por exemplo, o cluster de Park: Hawkins-Kennedy,
     arco doloroso e rotação externa resistida). No pós-operatório, a aba vira *Sinais de alerta*.
   - *Testes funcionais:* os testes do app indicados para a condição (por exemplo, elevação dos braços em
     vídeo, CKCUEST e Y-Balance do membro superior). *Fazer agora* abre o teste já ligado à condição; uma
     faixa no alto (*← Voltar para a avaliação*) traz de volta. No pós-operatório, o app avisa quando ainda é
     cedo para o teste.
   - *Testes físicos:* amplitude de movimento direita × esquerda (digitada ou *medir no vídeo* com a
     avaliação livre), com a porcentagem da referência e a diferença entre os lados; e **força**:
     *Digitar ou enviar o PDF*. Digite os valores de cada lado, ou envie o PDF do laudo do aplicativo do
     dinamômetro: o app lê o texto do PDF, preenche os valores que encontrar e marca em amarelo os que pedem
     conferência (corrija antes de salvar). O PDF fica guardado junto da medida. O app calcula a simetria
     (LSI), a razão rotação externa : interna e, com a massa no cadastro, a força por quilo (N/kg).
   - *Questionários:* dor (END 0 a 10), SPADI ou WOSI e a escala funcional específica do paciente (PSFS),
     com a faixa e a mudança desde a última aplicação, comparada com a mudança mínima importante.
   - *Laudo:* a síntese (alertas primeiro, depois o cluster principal ou a fase), as **recomendações**
     com as referências, as tabelas de cada etapa e *O que falta*. *Laudo para imprimir* gera o documento
     da condição; o laudo da sessão, a devolutiva, o caso clínico e a evolução também trazem a condição
     e os questionários.
   Testes feitos antes (até 60 dias) entram sozinhos; quando há mais de um, escolha qual usar.
6. **Resultado:** replay quadro a quadro com o esqueleto, variáveis por repetição, imagens da pior e da
   melhor repetição e vídeo anotado para baixar.
   - *Marcha e corrida:* filme de lado, com o corpo inteiro e os pés na imagem, pelo menos 3 passadas
     completas de cada pé (na esteira é mais fácil; para a corrida, 120 ou 240 qps dão tempos de contato
     mais finos). O app marca os **marcadores biomecânicos** do lado perto da câmera (acrômio, trocânter
     maior, epicôndilo lateral do fêmur, maléolo lateral, calcâneo e antepé) e calcula o **centro de massa**
     pela massa de cada segmento (de Leva, 1996; usa o sexo do cadastro). No replay, a caixa *Marcadores e
     centro de massa* mostra os marcadores, o rastro do centro de massa e a linha do apoio de cada pé (toque
     nela para ir ao momento). A seção *Ciclo* traz: a imagem dos marcadores com os nomes; os quadros-chave
     do ciclo mais típico (contato inicial, apoio médio, retirada do pé e balanço) com os ângulos e *o que
     observar*; as fases do ciclo de cada lado (apoio, balanço e duplo apoio na marcha; tempo de contato,
     tempo de voo, fator de carga e padrão de pisada na corrida); os ângulos-chave com a diferença entre os
     lados; e as **curvas do ciclo** de 0% a 100% (média ± desvio entre os ciclos) do joelho, quadril,
     tornozelo e centro de massa, com a faixa da marcha normal e mais curvas do pé, da canela e do tronco.
     Na corrida entram também a distância do calcanhar ao centro de massa no contato (sobrepasso) e a
     oscilação vertical do centro de massa. Filmado de frente ou de costas: queda da pelve, valgo e tronco
     em cada apoio e o deslocamento do centro de massa para os lados. Laudo, devolutiva (*Como você
     caminha* / *Como você corre*), evolução entre as sessões e aula da biblioteca trazem o ciclo. Atalho:
     *Livre → Marcha e corrida*.
7. **Avaliação livre (menu *Livre*):** para qualquer movimento, sem protocolo, em qualquer posição: em pé,
   na posição sentada, em decúbito dorsal (de barriga para cima), ventral (de bruços) ou lateral (de lado)
   e em quatro apoios.
   - *Escolha em 3 passos:* **1. Articulação** (ombro, cotovelo, punho e dedos, quadril, joelho,
     tornozelo, pescoço ou tronco), **2. Movimento** (por exemplo flexão, extensão, abdução, adução,
     rotação externa e interna, dorsiflexão, inclinação lateral) e **3. Posição do paciente** (a
     recomendada vem marcada). O cartão *Como medir* mostra uma figura do paciente na tela do celular, com o
     movimento tracejado, e diz como posicionar o paciente, onde fica a câmera, os pontos do goniômetro
     (eixo, braço fixo e braço móvel), os cuidados e a referência (AAOS). Posições e pontos de referência:
     Norkin & White (2016). O app mede só o sentido escolhido (a extensão, por exemplo) e avisa se ele não
     aparece no vídeo. Na inclinação lateral do pescoço e do tronco entram os dois lados, com a diferença.
     Em *Reconhecer sozinho*, o app descobre a articulação e o movimento.
   - *Reconhecimento:* o app detecta a posição do paciente e o movimento feito (articulação, sentido e
     lado, por exemplo *flexão do joelho direito em decúbito ventral*), desenha o goniômetro na articulação
     (eixo, braço fixo, braço móvel e os pontos anatômicos), mede a amplitude no pico do movimento, conta
     as repetições e compara com a referência de adultos (AAOS) e com o outro lado.
     Com o paciente em decúbito, as inclinações em relação à vertical saem da lista. Rotação do quadril: na
     posição sentada ou de bruços, joelho a 90°; rotação do ombro: braço e cotovelo a 90°.
   - *Câmera ao vivo:* esqueleto, goniômetro e ângulos na tela, com o lado direito em azul e o esquerdo em
     laranja. A caixa do movimento mostra o valor agora e o máximo (*Zerar* recomeça).
     Escolha no painel o que aparece no vídeo (membro inferior, superior, tronco e cabeça ou tudo) e a
     vista: **sagital** (de lado: flexão e extensão de ombro, cotovelo, quadril, joelho e tornozelo;
     inclinação do tronco, da coxa, da tíbia e do pé; anteriorização da cabeça) ou **frontal** (de frente
     ou de costas: abdução do ombro e do quadril, valgo e varo do joelho, inclinação lateral do tronco e da
     cabeça, linha dos ombros e obliquidade da pelve). O app detecta a vista sozinho, mas você pode trocar.
     *Congelar* pausa a imagem para ler os números. Com paciente escolhido, grave para guardar.
   - *Vídeo do celular:* análise completa, quadro a quadro.
   - *Resultado:* cartões dos movimentos reconhecidos (amplitude, referência, repetições, outro lado),
     replay com o goniômetro e os ângulos, um gráfico por ângulo ao longo do vídeo (toque no gráfico para ir
     ao momento), tabela com mínimo, máximo, amplitude e média de cada lado (toque no valor para ver o
     quadro), *Marcar este momento* (a imagem entra no laudo), *Medir de novo* (outra vista, posição ou
     medida, sem rastrear de novo) e vídeo anotado. O laudo da sessão junta a amplitude de movimento de
     todas as avaliações livres (direito × esquerdo) e a evolução mostra a amplitude entre as sessões. Os
     ângulos marcados como estimativa ou com aviso (lado longe da câmera, pontos pouco visíveis) pedem
     conferência.
   - *Punho e dedos:* escolha **Punho e dedos** na articulação. Movimentos: flexão, extensão, desvio
     radial e desvio ulnar do punho; *Dedos: fechar e abrir a mão* (MCF, IFP e IFD de cada dedo) e
     *Polegar* (MCF e IF). No passo 4, escolha a mão (direita, esquerda ou *Detectar sozinho*). O app usa o
     modelo da mão (21 pontos), que só precisa da mão e do punho na imagem, perto da câmera: flexão,
     extensão e dedos filmados de lado (do lado do dedo mínimo); desvios e polegar com a câmera no alto,
     olhando para a mão apoiada na mesa. O punho é medido a partir da posição do começo do vídeo (o modelo
     não vê o antebraço): comece com o punho reto e parado por 1 segundo, ou escolha no replay o quadro da
     posição neutra (*Usar este quadro como 0°*). No resultado: a amplitude do punho com o goniômetro no
     vídeo, ou um cartão por dedo com o **movimento ativo total (TAM)** e a faixa de cada articulação;
     a tabela *Neste quadro* com os valores de cada dedo (toque no dedo para ver os ângulos dele no vídeo e
     o gráfico dele). Valores em itálico ou com ⚠ são estimados em 3D (o dedo dobrou na direção da câmera).
     O laudo traz a tabela do TAM da mão direita e da esquerda (referência de 260° por dedo, ASSH, e 130° no
     polegar) e a evolução mostra o TAM de cada dedo entre as sessões. No goniômetro manual, *Sugerir pelo
     esqueleto* marca a MCF, a IFP e a IFD de cada dedo.
8. **Goniômetro:** numa foto, num vídeo do celular ou em *Goniômetro neste quadro* (no resultado de
   qualquer avaliação gravada). Toque em três pontos (ex.: quadril, joelho, tornozelo) ou meça um segmento
   *com a vertical* ou *com a horizontal*. Arraste os pontos para ajustar, com lupa sob o dedo, e use
   *Sugerir pelo esqueleto* para o app marcar a articulação. O ângulo e o complemento (180° − ângulo) vão
   para o laudo com a imagem.
9. **Comparar dois vídeos:** duas avaliações gravadas (ou vídeos do celular) lado a lado e tocando juntas.
   *Alinhar pelo pico do movimento* acerta os dois no momento de maior flexão; *◀ só B* e *só B ▶* ajustam
   à mão, quadro a quadro. *Espelhar* ajuda a comparar o lado direito com o esquerdo. *Guardar no laudo*
   salva a imagem lado a lado do instante atual.
10. **Documentos (na página do paciente):** laudo para o profissional, devolutiva para paciente, atleta ou
   treinador, evolução em gráficos e baterias por objetivo (LCA, corredor, tornozelo, ombro overhead,
   triagem de pré-temporada). Use *Imprimir ou salvar PDF*.

## 5. Dados e privacidade (LGPD)

- Pacientes, avaliações e imagens ficam **no aparelho** (o app funciona sem internet) e **na nuvem da
  conta** (Supabase, servidor em São Paulo). Cada profissional só vê os próprios pacientes; as regras do
  banco impedem qualquer outra conta, inclusive a do administrador, de ler esses dados.
- A sincronização é sozinha: ao abrir o app, a cada mudança e quando a internet volta. Sem internet, as
  mudanças esperam no aparelho (*Ajustes → Conta* mostra quantas). Vale a mudança mais recente; apagar num
  aparelho apaga nos outros.
- **Vídeos** só vão para a nuvem com a opção *Guardar também os vídeos na nuvem* (até 50 MB cada). Sem
  ela, os outros aparelhos mostram a análise com o esqueleto, sem o vídeo.
- Plano grátis do Supabase: 500 MB de banco e 1 GB de arquivos. O projeto pausa depois de 7 dias sem
  uso; o app continua funcionando no aparelho e volta a sincronizar quando o projeto é reativado no painel.
- O app só conversa com o servidor da conta e bloqueia conexões com outros sites. O envio de métricas de
  uso da biblioteca de pose do Google (MediaPipe) foi desativado.
- O backup em arquivo (*Ajustes → Baixar backup*) continua como cópia extra. É um arquivo com dados de
  saúde: guarde em local protegido e não envie por canais abertos.
- O rosto pode ser desfocado nas imagens dos documentos e no vídeo anotado (opção em Ajustes). Na
  comparação, vídeos do celular sem análise entram sem desfoque, porque não há esqueleto para achar o rosto.

## 6. Limites

- As medidas são estimativas 2D feitas por um modelo de pose. A qualidade depende de câmera parada e
  perpendicular ao movimento, boa luz, corpo inteiro no quadro e roupa que mostre as articulações.
- Na câmera ao vivo os números são uma leitura aproximada (modelo leve). Os números do laudo saem da
  análise completa feita depois de gravar.
- Na avaliação livre os ângulos são medidos no plano da imagem. As rotações só aparecem nas posições
  próprias (quadril na posição sentada ou de bruços, com o joelho a 90°; ombro com braço e cotovelo a 90°, filmado na
  linha do braço); rotação do tronco, pronação e supinação não aparecem num vídeo 2D. Filme bem de lado ou
  bem de frente; na diagonal o app avisa, e também quando o segmento sai do plano da câmera. No modelo do
  corpo, o punho é estimativa (poucos pontos da mão): para o punho e os dedos, use *Punho e dedos*.
- Punho e dedos: o modelo da mão estima os pontos em 2D e em 3D. O ângulo de cada articulação vem da
  imagem quando ela dobra de frente para a câmera; quando dobra na direção da câmera, é a estimativa 3D do
  modelo, menos precisa, marcada no app. Abdução dos dedos, oposição do polegar, pronação e supinação não
  são medidas. Nessas avaliações o rosto não é desfocado: enquadre só a mão e o punho.
- Marcha e corrida: os marcadores são o centro de cada articulação estimado pelo modelo, não marcadores
  colados na pele. Em vídeo comum filmado de lado, os ângulos do quadril e do joelho ficam perto dos de
  laboratório; o tornozelo e o lado longe da câmera (marcado como *estimado*) são menos precisos. De
  frente, a queda da pelve em 2D concorda só em parte com a medida 3D. O centro de massa e as distâncias
  em cm são aproximados (a distância até a câmera muda). Contato e retirada do pé vêm do movimento dos pés
  na imagem: cada quadro vale 1/qps (8 ms a 120 qps). Use para acompanhar a mudança do mesmo paciente,
  sempre filmado do mesmo jeito.
- Avaliação por condição: os clusters e as recomendações vêm de estudos com populações e critérios
  próprios (estão nas referências) e não substituem o raciocínio clínico. SPADI e WOSI entram pelo escore
  final, calculado na versão validada aplicada no papel ou no formulário oficial. A leitura do PDF de
  força depende do texto do PDF (PDF de imagem ou foto não tem texto para ler): confira sempre os valores
  preenchidos.
- O laudo é apoio à decisão: quem decide e assina é o profissional, junto com o exame clínico. O app não
  é dispositivo médico certificado.
- Vídeos do iPhone em HEVC podem não abrir em alguns navegadores. No iPhone, use
  *Ajustes → Câmera → Formatos → Mais compatível*. Para vídeo em câmera lenta já desacelerado, informe
  a taxa (120 ou 240 qps) no envio.

## 7. Para quem for mexer nos arquivos

- `js/motor/`: análise dos testes, com a mesma lógica da skill em Python, conferida por testes de paridade.
  `js/motor/livre.js` tem o catálogo de ângulos da avaliação livre (fórmula, sinal e pontos de cada um);
  `js/motor/adm.js`, os movimentos por articulação (posições, câmera, goniômetro e cuidados);
  `js/motor/mao.js`, os ângulos do punho e dos dedos com o modelo da mão (e `js/telas/mao.js`, a câmera e
  o resultado da mão); `js/motor/ciclo.js`, o ciclo da marcha e da corrida (marcadores, centro de massa de
  de Leva, eventos, fases, curvas normalizadas de 0% a 100% e quadros-chave); e `js/figuras.js`, as
  figuras do *Como medir*.
- `conteudo/*.json`: textos do método (achados, testes, baterias e referências).
  `conteudo/condicoes.json` tem as regiões, as condições e as etapas de cada uma (testes clínicos com
  sensibilidade, especificidade e razões de verossimilhança, clusters, testes funcionais, amplitude,
  força, questionários e as regras das recomendações), além dos movimentos de força e dos padrões de
  texto usados para achar cada um no PDF; `conteudo/questionarios.json`, os questionários (itens ou
  escores, pontuação, faixas e mudança mínima importante). Nova condição: acrescente em `condicoes` e no
  `regioes` da região, usando os testes de `testes_clinicos` (ou crie novos).
- Avaliação por condição: `js/motor/condicoes.js` (junta os dados da condição, calcula os clusters, a
  amplitude, a força, os questionários e as recomendações), `js/motor/questionarios.js` (pontuação),
  `js/pdf_forca.js` (leitura do PDF de força), `js/laudo_condicao.js` (blocos do laudo) e
  `js/telas/condicao.js` (telas).
- `js/telas/`, `css/`: telas e visual. `modelos/` e `vendor/mediapipe/`: modelos e biblioteca de pose.
- Conta e nuvem: `js/nuvem.js` (login e chamadas ao Supabase; a chave que está ali é pública por natureza),
  `js/sinc.js` (sincronização), `js/telas/conta.js` (telas de conta e Acessos) e `supabase/esquema.sql`
  (tabelas, regras de acesso e funções do administrador; rode no *SQL Editor* do Supabase para recriar o
  banco num projeto novo).
- **Depois de alterar qualquer arquivo**, rode `python3 ferramentas/gerar_sw.py .` dentro da pasta. Sem
  isso, os aparelhos continuam com a versão antiga guardada.
- Licenças: MediaPipe Tasks Vision 1.2.3 e modelos de pose e da mão (`modelos/hand_landmarker.task`), do
  Google, sob Apache 2.0
  (`vendor/mediapipe/LICENSE`). O arquivo `vision_bundle.mjs` foi modificado só para desativar o envio de
  métricas. pdf.js 6.5.438, da Mozilla, sob Apache 2.0 (`vendor/pdfjs-6.5.438/LICENSE`), carregado só
  quando um PDF é enviado. A fonte Archivo está sob SIL Open Font License (`fontes/OFL-Archivo.txt`).
