# IA de dentes no Estúdio de Imagem

O seletor de dentes (clareamento automático e "Um dente") usa por padrão uma detecção por cor.
Se existir um modelo de segmentação de dentes instalado, ele passa a ser usado automaticamente e a seleção fica mais precisa.
Tudo roda **no navegador da clínica** (onnxruntime-web, carregado do jsDelivr): nenhuma foto de paciente sai do aparelho.

## Como ativar

1. Obtenha um modelo de segmentação de dentes em fotos intraorais e exporte para **ONNX** (veja o contrato abaixo).
2. Copie o arquivo para `public/models/dentes.onnx` e faça o deploy.
3. (Opcional) Crie `public/models/dentes.json` ao lado, para ajustar o pré e o pós-processamento.

Sem o arquivo, o painel mostra "Modelo de IA não instalado: usando detecção por cor" e tudo continua funcionando.

## Contrato do modelo

- **Entrada**: tensor `[1, 3, H, W]`, RGB, valores 0–1 normalizados com média `[0.485, 0.456, 0.406]` e desvio `[0.229, 0.224, 0.225]` (ImageNet). Se o modelo não fixar H e W, usa-se 512.
- **Saída**: `[1, 1, H, W]` (logit de dente, com sigmoide) ou `[1, C, H, W]` (classes, com softmax; a classe de dente é a de índice 1 por padrão).

`dentes.json` (todos os campos opcionais):

```json
{
  "tamanho": 512,
  "media": [0.485, 0.456, 0.406],
  "desvio": [0.229, 0.224, 0.225],
  "saida": "sigmoid",
  "classeDente": 1
}
```

`saida` pode ser `"sigmoid"`, `"softmax"` ou `"prob"` (o modelo já devolve probabilidade 0–1).

## Como a IA entra no seletor

- **Clarear dentes automaticamente / Arcada / Contorno livre**: o mapa da IA substitui a detecção por cor; só se descartam pixels claramente de gengiva ou lábio, caso o modelo erre.
- **Um dente**: a seleção cresce a partir do traço do mouse sobre o mapa da IA, sem cruzar os sulcos entre dentes e sem sair da elipse-limite.
- Se a IA falhar ou o modelo não existir, volta sozinho à detecção por cor.

## Onde conseguir um modelo

Não há modelo incluído neste repositório. Projetos abertos de segmentação de dentes em fotos intraorais, como o **SegmentAnyTooth**
(framework aberto de enumeração e segmentação de dentes em fotos intraorais) e o conjunto **AlphaDent** (fotos de câmera DSLR com
máscaras, pesos e códigos sob licença aberta), são pontos de partida. Confira a licença de cada um antes de usar em produção e exporte
para ONNX (`torch.onnx.export`) seguindo o contrato acima.

## Ajustes finos para o futuro

- Treinar/ajustar com as fotos da própria clínica (com consentimento do paciente e conforme a LGPD).
- Modelos maiores ficam lentos no navegador: prefira entrada 512×512 e modelos leves (MobileNet/EfficientNet no encoder).

## "Um dente" com o MobileSAM (Segment Anything leve)

Modelo genérico: não precisa de dados de dentes. Você passa o mouse sobre o dente e ele devolve o contorno exato.
Roda no navegador (onnxruntime-web). Se os arquivos abaixo não puderem ser baixados, o "Um dente" usa a seleção por cor.

Os arquivos **não ficam no repositório nem no deploy** (ocupavam 43 MB em cada publicação). O navegador baixa da
revisão fixa `b5e8e2f` de `Acly/MobileSAM` no Hugging Face e guarda em cache (endereços em `src/lib/samDentes.ts`):

| Arquivo | Tamanho aprox. | Função |
|---|---|---|
| `mobile_sam_image_encoder.onnx` | 28 MB | roda uma vez por imagem (alguns segundos na 1ª vez) |
| `sam_mask_decoder_single.onnx` | 16,5 MB | roda a cada seleção |

Formato verificado nos arquivos de Acly/MobileSAM: o **encoder** recebe um tensor float32 `[altura, largura, 3]` (HWC, sem lote)
com RGB em **0–255** e faz sozinho o redimensionamento, a normalização e o preenchimento; a saída é o embedding `[1, 256, 64, 64]`.
O **decoder** recebe `image_embeddings`, `point_coords` (no quadro com lado maior 1024), `point_labels`, `mask_input`,
`has_mask_input` e `orig_im_size`, e devolve `masks` (logits > 0 = dente). O nome da entrada do encoder pode ser trocado em
`public/models/sam.json` (opcional):

```json
{ "entradaEncoder": "input_image" }
```

**Licença:** o código do MobileSAM é Apache-2.0 (o espelho em Hugging Face de Acly está marcado como MIT). Confira a
licença exata dos arquivos que baixar antes de usar em produção; o conjunto de imagens original do SAM (SA-1B) tem licença de pesquisa.

**Como funciona no editor:** ao escolher "Um dente", o editor prepara a imagem. Clique no dente (ou passe o mouse sobre ele:
até 5 pontos do traço são usados) e a máscara do modelo é guardada na marcação, com desfazer/refazer normais. Pixels claramente
de gengiva ou lábio dentro do contorno ainda são descartados por cor.
