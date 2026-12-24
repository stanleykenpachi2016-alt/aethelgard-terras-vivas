# Aethelgard: Terras Vivas — 3D Multiplayer Fantasy Open World Life Simulator

Protótipo jogável 3D (WebGL2 / Three.js + TypeScript + Servidor Autoritativo WebSocket em Node.js), projetado com estética **estilizada-realista orgânica** (sem blocos ou voxels no estilo Minecraft).

## O que está implementado no Protótipo v0.1

1. **Paisagem 3D Orgânica & 4 Biomas Interconectados** ([`WorldTerrain.ts`](src/world/WorldTerrain.ts), [`WaterSystem.ts`](src/world/WaterSystem.ts), [`VegetationAndProps.ts`](src/world/VegetationAndProps.ts))
   - Terreno contínuo de altura suave (`220×220` vértices) com ruído FBM + *ridged multifractal* + *domain warping* e transição suave por altitude, inclinação e bioma.
   - **Planícies do Lago Cristal**, **Floresta Temperada**, **Montanhas Nevadas** (com picos alpinos e **Cachoeira animada com névoa**) e **Mata Encantada** (árvores bioluminescentes, cogumelos luminosos e **Santuário de Pedras do Curupira**).
   - Shader customizado de água reflexiva com ondas animadas, profundidade, espuma na margem e peixes nadando abaixo da superfície.
2. **Personagem 3D Customizável & Controle em 3ª Pessoa** ([`CharacterMesh.ts`](src/player/CharacterMesh.ts), [`PlayerController.ts`](src/player/PlayerController.ts))
   - Modelo humanoide articulado com customização ao vivo (silhueta, pele, 4 penteados, cores de cabelo/olhos/túnica/calça/manto, ferramentas na mão).
   - Câmera orbital suave com colisão de terreno, corrida, pulo, nado com flutuabilidade e atributos de simulação de vida (Vida, Vigor, Fome, Energia).
3. **Ecossistema Vivo Autônomo & Folclore Brasileiro** ([`AnimalModels.ts`](src/ecosystem/AnimalModels.ts), [`EcosystemManager.ts`](src/ecosystem/EcosystemManager.ts))
   - Fauna 3D orgânica animada: **Cervos**, **Lobos**, **Raposas**, **Coelhos** e **Águias** com máquina de estados autônoma (`GRAZING`, `DRINKING`, `WANDERING`, `SLEEPING`, `FLEEING`, `STALKING`, `HUNTING`, `SHELTERING`, `SOARING`) e otimização de LOD por distância.
   - Folclore Brasileiro: **Boitatá** (serpente de fogo espectral mais intensa ao entardecer/noite) e **Curupira** (guardião do santuário com cabelos flamejantes e pés virados para trás).
4. **Coleta, Inventário, Artesanato & Mercador Viajante** ([`ResourceManager.ts`](src/resources/ResourceManager.ts))
   - Coleta de Madeira, Pedra, Minério de Ferro, Cristal Arcano, Frutas Silvestres, Ervas Medicinais e Cogumelos Luminosos com regeneração automática.
   - Artesanato funcional e **Bento, o Mercador Viajante**, que percorre a estrada comprando e vendendo itens por ouro.
5. **Sistema Modular de Construção de Casas** ([`BuildingSystem.ts`](src/building/BuildingSystem.ts))
   - 13 peças arquitetônicas detalhadas (fundações de pedra, pisos de carvalho, paredes enxaimel, janelas com brilho noturno, portas com dobradiça interativa, telhados inclinados com telhas, escadas, cercas, cama para dormir até o amanhecer, fogueira funcional para cozinhar, mesa/cadeira para sentar, poste de lanterna e baú) com holograma de encaixe, rotação, demolição e salvamento persistente.
6. **Ciclo Dia/Noite, Clima Dinâmico & Áudio Procedural** ([`AtmosphereSystem.ts`](src/atmosphere/AtmosphereSystem.ts), [`AudioSystem.ts`](src/audio/AudioSystem.ts))
   - Céu com shader atmosférico, sol, lua, estrelas, nuvens 3D, vaga-lumes noturnos, chuva, tempestade com relâmpagos e nevasca alpina.
7. **Fundação Multiplayer Autoritativa** ([`WorldServer.ts`](server/WorldServer.ts), [`MultiplayerClient.ts`](src/network/MultiplayerClient.ts))
   - Servidor WebSocket autoritativo com sincronização de avatares 3D a 20Hz, persistência de construções em disco, chat e validação antiduplicação de recursos.

## Comandos

```bash
npm install
npm run dev           # Cliente 3D em modo desenvolvimento (porta 5173)
npm run server        # Servidor multiplayer WebSocket (porta 8081)
npm run test:server   # Testes automatizados do servidor autoritativo
npm run build         # Build de produção padrão
npm run build:single  # Build autocontido em arquivo único HTML
```

## Próximas Fases (Roadmap)

- **Fase 2–3**: Combate corpo-a-corpo/arcos/magias com esquiva e bloqueio, mais biomas (Deserto, Pântano, Floresta Tropical, Cavernas subterrâneas) e criaturas míticas adicionais (Dragão, Iara, Saci-Pererê, Cuca, Lobisomem).
- **Fase 4–5**: Agricultura (plantio/colheita), montarias (cavalos), lojas fixas com alfaiate e sistema de profissões.
- **Fase 6–7**: Sharding espacial no servidor multiplayer, autenticação de contas e persistência em banco de dados escalável.
