# Checklist manual: Divulgação (migração 014)

Antes: rode `supabase/migrations/014_divulgacao.sql` (cria também o bucket privado `divulgacao`) e os blocos de
`014_divulgacao_testes.sql`. Use usuários de teste, nunca clientes ou e-mails reais.

## Marketing
- [ ] Menu **Divulgação** aparece; **Nova campanha** "Black Friday TESTE" com fim no futuro.
- [ ] Enviar capa.
- [ ] Arrastar de uma vez: uma imagem, um PDF e um ZIP **maior que 6 MB** (testa o envio TUS no Supabase real).
- [ ] Adicionar **Vídeo (link)** do YouTube e um **Texto pronto**.
- [ ] Link `javascript:alert(1)` é recusado; `http://` também.
- [ ] Um `.txt` renomeado para `.png` é recusado ("não corresponde à extensão").
- [ ] Imagem acima de 20 MB e PDF acima de 50 MB são recusados.
- [ ] Reordenar com as setas; **Ver como vendedor**; **Publicar** a campanha e os materiais.

## Vendedor (use também o celular)
- [ ] Cartão **Divulgação** no dashboard; campanha em **Ativas** com selo "Novo".
- [ ] Baixar imagem, PDF e ZIP; ampliar a imagem.
- [ ] Abrir e copiar o link do vídeo (domínio visível); copiar o texto e colar no WhatsApp.
- [ ] `/marketing/divulgacao` e `/admin/divulgacao` mostram **Acesso negado**.

## Marketing de novo
- [ ] Aba **Uso**: o vendedor de teste aparece; materiais não usados listados.
- [ ] Mudar o fim para ontem: some de **Ativas** e aparece em **Encerradas** no vendedor.
- [ ] **Despublicar**: some do vendedor.
- [ ] **Duplicar**: cópia em rascunho, sem datas. Excluir a original e conferir que os arquivos da cópia ainda baixam.
- [ ] **Materiais institucionais**: publicar um e ver na aba "Institucional" do vendedor.

## Outros papéis
- [ ] Analista: vê **Divulgação** só com o publicado; sem botões de gestão; URLs de gestão negadas.
- [ ] Financeiro: sem menu; qualquer URL de Divulgação mostra **Acesso negado**.
- [ ] Admin: `/admin/divulgacao` com as mesmas ações do marketing.
