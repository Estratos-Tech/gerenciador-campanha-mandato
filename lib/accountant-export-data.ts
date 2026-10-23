import type { FinanceContractorRole } from '@/lib/campaign-types';

// Base oficial importada de exportacao_lancamentos (5).csv em 29/09/2026.
const rawAccountantExpenses = `
823723|488.129.861-53|Herbert Marcelo Rigonatto de Souza|PF|Outro|Locação de imóvel|9000.00|CONTRATODELOCAODEIMV|2026-08-12|0.00|||Locação de imóvel comercial — sede
786134|23.299.682/0001-80|A4 CONFECCOES E COMERCIO LTDA|PJ|Prestador PJ|Material de Campanha|2500.00|722|2026-08-28|2500.00|2026-08-28|000000000082801|Material gráfico — A4 CONFECCOES E COMERCIO LTDA · documento 722
842392|||PF|Outro|Encargos financeiros|0.50|202608281050|2026-08-28|0.50|2026-08-28|202608281050|TARIFA PIX ENVIADO - TAR. AGRUPADAS - OCORRENCIA 28/08/2026
790749|57.387.028/0001-40|TECH TO YOU LTDA|PJ|Prestador PJ|Serviços de Terceiros (PJ)|7120.00|1674D96461F34D90A8C9|2026-08-29|2120.00|2026-09-03|000000000090301|Prestador PJ — TECH TO YOU LTDA
787460|028.796.913-46|Francisco Diego da Silva|PF|Outro|Comunicação|750.00|23599|2026-08-31|750.00|2026-08-31|83101|Produção de jingle — Francisco Diego da Silva
788496|31.142.054/0001-15|RK GRAFICA E COMUNICACAO VISUAL LTDA|PJ|Prestador PJ|Material de Campanha|15531.00|397|2026-08-31|15531.00|2026-09-01|90101|Material gráfico — RK GRAFICA E COMUNICACAO VISUAL LTDA · documento 397
790029|47.700.183/0001-11|VITORIA TERRA COMUNICACOES LTDA|PJ|Prestador PJ|Serviços de Terceiros (PJ)|40000.00|CTRVITORIATERRA31082|2026-08-31|20000.00|2026-09-03|000000000090302|Prestador PJ — VITORIA TERRA COMUNICACOES LTDA
842393|||PF|Outro|Encargos financeiros|0.50|202608311050|2026-08-31|0.50|2026-08-31|202608311050|TARIFA PIX ENVIADO - TAR. AGRUPADAS - OCORRENCIA 31/08/2026
789986|001.506.591-05|Tcharles Gomes Oliveira|PF|Coordenador|Pessoal - Contrato PF|10000.00|CTRTCHARLES010926|2026-09-01|5000.00|2026-09-02|000000000090203|Coordenador — Tcharles Gomes Oliveira
793768|712.521.501-72|Ana Lucia da Silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|AnaLuciadaSilva|2026-09-01|750.00|2026-09-11|91105|Cabo eleitoral — Ana Lucia da Silva
793773|033.357.691-80|Andressa Martins Ferreira|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|AndressaMartinsFerre|2026-09-01|750.00|2026-09-11|91107|Cabo eleitoral — Andressa Martins Ferreira
793774|064.439.211-86|Danielle Rhayane Rodrigues Barbosa|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|DanielleRhayaneRodri|2026-09-01|750.00|2026-09-11|91103|Cabo eleitoral — Danielle Rhayane Rodrigues Barbosa
793777|846.928.801-63|Zaly Alves dos Santos|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|ZalyAlvesdosSantos|2026-09-01|750.00|2026-09-11|91102|Cabo eleitoral — Zaly Alves dos Santos
806418|939.341.731-87|Jaime Serafim de Sousa|PF|Coordenador|Pessoal - Contrato PF|3000.00|JAIMESERAFIMDESOUSA|2026-09-01|1500.00|2026-09-11|91114|Coordenador — Jaime Serafim de Sousa
806620|718.861.841-00|Ediane Bezerra da Rocha|PF|Coordenador|Pessoal - Contrato PF|5000.00|EdianeBezerradaRocha|2026-09-01|5000.00|2026-09-28|92804, 91109|Coordenador — Ediane Bezerra da Rocha
806853|056.091.721-01|Bruna Caldas Bonfim Da Silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|BrunaCaldasBonfimDaS|2026-09-01|750.00|2026-09-14|91402|Cabo eleitoral — Bruna Caldas Bonfim Da Silva
806864|903.616.951-87|Edson Carlos Pereira da Silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|EdsonCarlosPereirada|2026-09-01|750.00|2026-09-14|91406|Cabo eleitoral — Edson Carlos Pereira da Silva
806935|047.580.521-66|Elleny Rilvia Costa SILVA|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|EllenyRilviaCostaSil|2026-09-01|750.00|2026-09-14|91408|Cabo eleitoral — Elleny Rilvia Costa SILVA
807059|028.583.231-00|Felipe Alves Miranda|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|FelipeAlvesMiranda|2026-09-01|1500.00|2026-09-14|91410, 91117|Cabo eleitoral — Felipe Alves Miranda
807160|096.266.791-90|Isabelly Pedrosa Alencar|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|IsabellyPedrosaAle|2026-09-01|0.00|||Cabo eleitoral — Isabelly Pedrosa Alencar
808018|561.202.811-34|Marinete Rodrigues da Silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|MarineteRodriguesdaS|2026-09-01|750.00|2026-09-14|91407|Cabo eleitoral — Marinete Rodrigues da Silva
808040|019.537.461-44|Neusenita de Souza dos Santos|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|NeusenitadeSouzadosS|2026-09-01|750.00|2026-09-14|91409|Cabo eleitoral — Neusenita de Souza dos Santos
808214|070.123.131-96|Yasmin Batista Rocha|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|YASMINBATISTAROCHA|2026-09-01|750.00|2026-09-14|91414|Cabo eleitoral — Yasmin Batista Rocha
809383|002.084.611-83|gilmara de lourdes candido|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|GilmaraCndido|2026-09-01|750.00|2026-09-15|91504|Cabo eleitoral — gilmara de lourdes candido
809702|002.769.901-37|Acassio Anderson Oliveira de Sales|PF|Locação|Locação de veículos|4500.00|SCH9D45|2026-09-01|2250.00|2026-09-10|91001|Locação de veículo com motorista — Acassio Anderson Oliveira de Sales
817146|742.581.921-04|Antonia Claudia Caetano nazario|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|AntniaCludiaCaetanoN|2026-09-01|750.00|2026-09-11|91104|Cabo eleitoral — Antonia Claudia Caetano nazario
817275|711.075.761-72|Maria de Fátima Pedrosa de Figueiredo|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|MariadeFtimaPedrosad|2026-09-01|750.00|2026-09-11|91108|Cabo eleitoral — Maria de Fátima Pedrosa de Figueiredo
821628|069.557.581-36|Rebeca Melo Martins|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|Rebeca|2026-09-01|750.00|2026-09-15|91506|Cabo eleitoral — Rebeca Melo Martins
822737|107.451.157-30|Thattyana Dias Custódio|PF|Coordenador|Pessoal - Contrato PF|10000.00|ThattyanaDiasCustdio|2026-09-01|0.00|||Coordenador — Thattyana Dias Custódio
822772|056.906.141-57|Jorge Luiz Alves da Silva|PF|Coordenador|Pessoal - Contrato PF|5000.00|JorgeLuizAlvesdaSilv|2026-09-01|5000.00|2026-09-28|92801, 91110|Coordenador — Jorge Luiz Alves da Silva
822790|805.824.861-49|Lêda da Silva Reis|PF|Coordenador|Pessoal - Contrato PF|4500.00|LdadaSilvaReis|2026-09-01|4500.00|2026-09-28|92805, 91111|Coordenador — Lêda da Silva Reis
842394|||PF|Outro|Encargos financeiros|0.50|202609011050|2026-09-01|0.50|2026-09-01|202609011050|TARIFA PIX ENVIADO - TAR. AGRUPADAS - OCORRENCIA 01/09/2026
860372|002.300.913-69|Andréa Castro Oliveira de Araujo|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|ANDREACASTRODEOLIVEI|2026-09-01|750.00|2026-09-23|92302|Cabo eleitoral — Andréa Castro Oliveira de Araujo
789873|864.682.861-15|Leandro de Oliveira Araújo|PF|Coordenador|Pessoal - Contrato PF|3000.00|01092026|2026-09-02|1500.00|2026-09-02|000000000090201|Coordenador — Leandro de Oliveira Araújo
789963|723.985.313-68|Hiomone Oliveira Rodrigues|PF|Coordenador|Pessoal - Contrato PF|5100.00|01092026H|2026-09-02|2550.00|2026-09-02|000000000090202|Coordenador — Hiomone Oliveira Rodrigues
792211|069.383.303-36|Mariana Pereira Da Costa|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|0209001|2026-09-02|750.00|2026-09-09|90901|Cabo eleitoral — Mariana Pereira Da Costa
842395|||PF|Outro|Encargos financeiros|1.00|202609021100|2026-09-02|1.00|2026-09-02|202609021100|TARIFA PIX ENVIADO - TAR. AGRUPADAS - OCORRENCIA 02/09/2026
842396|||PF|Outro|Encargos financeiros|0.50|202609031050|2026-09-03|0.50|2026-09-03|202609031050|TARIFA PIX ENVIADO - TAR. AGRUPADAS - OCORRENCIA 03/09/2026
861010|038.272.901-39|Taise de oliveira Alves|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|TaisedeOliveiraAlves|2026-09-03|750.00|2026-09-14|91413|Cabo eleitoral — Taise de oliveira Alves
793737|11.948.180/0002-35|AUTO POSTO NM 16 LTDA|PJ|Combustível|Combustível|274.18|2538|2026-09-04|274.18|2026-09-04|000000000090401|Combustível — AUTO POSTO NM 16 LTDA
796939|052.581.451-58|Joao Vitor Dias Naves|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|JoVitorDiasNaves|2026-09-04|750.00|2026-09-16|91609|Cabo eleitoral — Joao Vitor Dias Naves
801571|10.858.049/0001-33|JP DE CARVALHO DERIVADOS DE PETROLEO LTDA|PJ|Combustível|Combustível|310.67|445355|2026-09-04|310.67|2026-09-04|90402|Combustível — JP DE CARVALHO DERIVADOS DE PETROLEO LTDA
803063|013.888.821-32|Andrielle Rosa Gomes|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|AndrielleRosaGomes|2026-09-04|750.00|2026-09-08|90801|Cabo eleitoral — Andrielle Rosa Gomes
806351|844.088.631-49|HERIMAR NAZARIO DA COSTA|PF|Coordenador|Pessoal - Contrato PF|4500.00|HerimarNazariodaCost|2026-09-04|4500.00|2026-09-28|92803, 91112|Coordenador — HERIMAR NAZARIO DA COSTA
806707|029.752.471-25|Janayara Crispiano Lima da Silva|PF|Coordenador|Pessoal - Contrato PF|4000.00|JanayaraLima|2026-09-04|4000.00|2026-09-28|92802, 91113|Coordenador — Janayara Crispiano Lima da Silva
807464|022.326.461-06|Karoline Pires Gomes|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|KarolinePiresGomes|2026-09-04|750.00|2026-09-15|91512|Cabo eleitoral — Karoline Pires Gomes
807822|089.065.791-28|Luana Gabrielly Barbosa da Costa|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|LuanaGabriellyBarbos|2026-09-04|750.00|2026-09-15|91518|Cabo eleitoral — Luana Gabrielly Barbosa da Costa
807878|052.459.181-45|Luciene de Santana Silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|LucienedeSantanaSilv|2026-09-04|750.00|2026-09-15|91513|Cabo eleitoral — Luciene de Santana Silva
808067|885.350.101-49|Rutileia de Oliveira casa grande dos t|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|Rutileiadeoliveiraca|2026-09-04|750.00|2026-09-15|91515|Cabo eleitoral — Rutileia de Oliveira casa grande dos t
808099|874.943.291-53|Wesley Borges Sales|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|WesleyBorgesSales|2026-09-04|750.00|2026-09-15|91519|Cabo eleitoral — Wesley Borges Sales
809867|957.214.441-34|Natália Barbosa dos Santos|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|NatliaBarbosadosSant|2026-09-04|750.00|2026-09-15|91517|Cabo eleitoral — Natália Barbosa dos Santos
809924|476.791.663-15|Sonia maria cordeiro da silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|SniaMaria|2026-09-04|750.00|2026-09-16|91601|Cabo eleitoral — Sonia maria cordeiro da silva
817254|057.512.871-26|Lucas Gabriel Barbosa da Costa|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|LucasGabrielBarbosad|2026-09-04|750.00|2026-09-15|91514|Cabo eleitoral — Lucas Gabriel Barbosa da Costa
817437|075.681.251-81|Sarah stefany Cordeiro da Silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|SarahStefane|2026-09-04|750.00|2026-09-16|91602|Cabo eleitoral — Sarah stefany Cordeiro da Silva
796419|089.571.481-75|Vitor Vinicius Silva da Mata|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|VitorVinciusSilvadaM|2026-09-05|750.00|2026-09-11|91115|Cabo eleitoral — Vitor Vinicius Silva da Mata
796431|741.949.251-49|Fabiana Berto Felix|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|FabianaBertoFelix|2026-09-05|750.00|2026-09-11|91116|Cabo eleitoral — Fabiana Berto Felix
796442|062.777.841-02|Ednei Gonzaga de Souza Araujo|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|dneiGonzagadeSouzaAr|2026-09-05|750.00|2026-09-14|91405|Cabo eleitoral — Ednei Gonzaga de Souza Araujo
796459|062.707.361-10|Karina Gonzaga de Souza|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|KarinaGonzagadeSouza|2026-09-05|750.00|2026-09-14|91404|Cabo eleitoral — Karina Gonzaga de Souza
796922|31.142.054/0001-15|RK GRAFICA E COMUNICACAO VISUAL LTDA|PJ|Prestador PJ|Material de Campanha|4600.00|408|2026-09-05|4600.00|2026-09-09|90803|Material gráfico — RK GRAFICA E COMUNICACAO VISUAL LTDA · documento 408
807075|071.887.891-42|GABRIEL ROSA DE AZEVEDO|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|GabrielRosadeAzevedo|2026-09-05|750.00|2026-09-16|91608|Cabo eleitoral — GABRIEL ROSA DE AZEVEDO
807791|024.318.161-25|Leandro Ribeiro de Lacerda|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|LeandroRibeirodeLace|2026-09-05|750.00|2026-09-14|91403|Cabo eleitoral — Leandro Ribeiro de Lacerda
808996|689.618.631-34|Ana Paula Cândido Chagas|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|AnaPaulaCandido|2026-09-05|750.00|2026-09-15|91502|Cabo eleitoral — Ana Paula Cândido Chagas
809264|723.352.621-49|Anderson Guedes Miranda|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|AndersonMiranda|2026-09-05|750.00|2026-09-15|91505|Cabo eleitoral — Anderson Guedes Miranda
809479|044.259.881-59|Johnathan Cordeiro|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|JohnatanCordeiro|2026-09-05|750.00|2026-09-15|91520|Cabo eleitoral — Johnathan Cordeiro
809823|152.929.592-00|Maria da solidade Crispiano da Silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|MariadaSolidade|2026-09-05|750.00|2026-09-16|91605|Cabo eleitoral — Maria da solidade Crispiano da Silva
809897|081.647.511-38|PEDRO RODRIGUES REIS|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|PedroRodriguesReis|2026-09-05|750.00|2026-09-15|91503|Cabo eleitoral — PEDRO RODRIGUES REIS
817163|058.863.351-88|Bianca Sousa Prudencio|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|BiancaSousaPrudencio|2026-09-05|750.00|2026-09-16|91607|Cabo eleitoral — Bianca Sousa Prudencio
817176|056.113.481-22|Camila Aparecida de Araújo de souza|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|CamilaAparecidadeAra|2026-09-05|750.00|2026-09-11|91106|Cabo eleitoral — Camila Aparecida de Araújo de souza
817227|916.497.061-20|Guiomar da Silva nascimento|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|GuiomardaSilvaNascim|2026-09-05|750.00|2026-09-15|91507|Cabo eleitoral — Guiomar da Silva nascimento
860273|002.251.641-75|Camucé André de Lima Silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|CamucAndrdeLimaSilva|2026-09-05|750.00|2026-09-16|91603|Cabo eleitoral — Camucé André de Lima Silva
860279|058.872.261-88|Leticia Sousa Prudencio|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|LetciaSousaPrudencio|2026-09-05|750.00|2026-09-16|91606|Cabo eleitoral — Leticia Sousa Prudencio
861035|909.836.021-15|Fernanda Santos Oliveira prudencio|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|FernandaPrudencio|2026-09-05|750.00|2026-09-16|91604|Cabo eleitoral — Fernanda Santos Oliveira prudencio
817200|057.136.031-99|Giovanna Brizola Caselli Pinto Costa|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|GiovannaBrizolaCasse|2026-09-06|750.00|2026-09-11|91101|Cabo eleitoral — Giovanna Brizola Caselli Pinto Costa
817238|070.281.731-78|Lara Geovana Candido Cardoso|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|LaraGeovanaCndidoCar|2026-09-06|750.00|2026-09-15|91509|Cabo eleitoral — Lara Geovana Candido Cardoso
860330|086.441.031-05|Ana Clara Cândido de oliveira|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|AnaClaraCndidodeOliv|2026-09-06|750.00|2026-09-15|91508|Cabo eleitoral — Ana Clara Cândido de oliveira
802353|13.347.016/0001-17|FACEBOOK SERVICOS ONLINE DO BRASIL LTDA.|PJ|Prestador PJ|Impulsionamento|5000.00|90802|2026-09-07|5000.00|2026-09-08|90802|Impulsionamento Meta — 90802
802920|05.506.560/0001-36|NUCLEO DE INFORMACAO E COORDENACAO DO PONTO BR - NIC .BR|PJ|Prestador PJ|Serviços de Terceiros (PJ)|40.00|47740875|2026-09-08|40.00|2026-09-09|90804|Domínio de internet — NUCLEO DE INFORMACAO E COORDENACAO DO PONTO BR - NIC .BR
817292|705.290.001-72|Maria dos santos Roriz|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|MariadosSantosRoriz|2026-09-08|750.00|2026-09-15|91516|Cabo eleitoral — Maria dos santos Roriz
860357|032.304.871-41|Klebyo junnyo Cardoso araujo|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|KlebyoJunnyoCardosoA|2026-09-08|750.00|2026-09-23|92303|Cabo eleitoral — Klebyo junnyo Cardoso araujo
817215|030.552.861-03|Guilherme Targino Silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|GuilhermeTarginoSilv|2026-09-09|750.00|2026-09-15|91511|Cabo eleitoral — Guilherme Targino Silva
817323|700.595.781-49|Maria Lucimar Silva dos Santos|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|1|2026-09-09|750.00|2026-09-14|91411|Cabo eleitoral — Maria Lucimar Silva dos Santos
817359|611.308.001-30|Matias de Azevedo da Costa|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|MatiasAzevedo|2026-09-09|750.00|2026-09-15|91510|Cabo eleitoral — Matias de Azevedo da Costa
821599|538.741.961-00|Jair matias de Oliveira|PF|Cabo Eleitoral|Pessoal - Contrato PF|1300.00|JairMatiasdeOliveira|2026-09-09|650.00|2026-09-23|92304|Cabo eleitoral — Jair matias de Oliveira
821611|657.791.001-44|Laura Alves da Silva|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|LauraAlvesdaSil|2026-09-09|750.00|2026-09-15|91501|Cabo eleitoral — Laura Alves da Silva
860368|552.045.461-20|Vera Lúcia Ferreira do nascimento|PF|Cabo Eleitoral|Pessoal - Contrato PF|4000.00|VeraLciaFerreiradoNa|2026-09-09|2000.00|2026-09-23|92301|Cabo eleitoral — Vera Lúcia Ferreira do nascimento
860337|579.435.401-15|Eron Álvares Rios|PF|Cabo Eleitoral|Pessoal - Contrato PF|1300.00|EronlvaresRios|2026-09-10|650.00|2026-09-23|92305|Cabo eleitoral — Eron Álvares Rios
860342|039.608.271-80|Isabel Cristina Ferreira Trindade rios|PF|Cabo Eleitoral|Pessoal - Contrato PF|1300.00|IsabelCristinaFerrei|2026-09-10|650.00|2026-09-24|92401|Cabo eleitoral — Isabel Cristina Ferreira Trindade rios
860366|084.296.021-00|Victor Hugo Ferreira da Silva Santos|PF|Cabo Eleitoral|Pessoal - Contrato PF|1300.00|VictorHugoFerreirada|2026-09-10|650.00|2026-09-24|92402|Cabo eleitoral — Victor Hugo Ferreira da Silva Santos
825335|11.948.180/0002-35|AUTO POSTO NM 16 LTDA|PJ|Combustível|Combustível|255.26|149711|2026-09-11|255.26|2026-09-11|186019764|Combustível — AUTO POSTO NM 16 LTDA
860688|10.858.049/0001-33|JP DE CARVALHO DERIVADOS DE PETROLEO LTDA|PJ|Combustível|Combustível|243.07|445808|2026-09-11|243.07|2026-09-11|686077|Combustível — JP DE CARVALHO DERIVADOS DE PETROLEO LTDA
860318|726.521.281-91|Adriana Ferreira do Nascimento|PF|Cabo Eleitoral|Pessoal - Contrato PF|1300.00|AdrianaFerreiradoNas|2026-09-13|650.00|2026-09-24|92403|Cabo eleitoral — Adriana Ferreira do Nascimento
860361|610.078.621-49|Marcos Wellington Mariano Rocha|PF|Cabo Eleitoral|Pessoal - Contrato PF|1300.00|MarcosWellingtonMari|2026-09-13|650.00|2026-09-24|92404|Cabo eleitoral — Marcos Wellington Mariano Rocha
860347|893.065.031-72|Joanes Dias Pereira|PF|Cabo Eleitoral|Pessoal - Contrato PF|1500.00|JoanesDiasPereira|2026-09-14|750.00|2026-09-14|91412|Cabo eleitoral — Joanes Dias Pereira
860708|16.557.959/0001-62|AUTO POSTO SAMDU LTDA|PJ|Combustível|Combustível|269.16|6070|2026-09-14|269.16|2026-09-14|91415|Combustível — AUTO POSTO SAMDU LTDA
861180|31.142.054/0001-15|RK GRAFICA E COMUNICACAO VISUAL LTDA|PJ|Prestador PJ|Material de Campanha|5220.00|416|2026-09-14|5220.00|2026-09-25|92501|Material gráfico — RK GRAFICA E COMUNICACAO VISUAL LTDA · documento 416
860509|11.948.180/0002-35|AUTO POSTO NM 16 LTDA|PJ|Combustível|Combustível|265.84|2590|2026-09-15|265.84|2026-09-15|236720|Combustível — AUTO POSTO NM 16 LTDA
860542|11.948.180/0002-35|AUTO POSTO NM 16 LTDA|PJ|Combustível|Combustível|280.70|2588|2026-09-15|280.70|2026-09-15|514583|Combustível — AUTO POSTO NM 16 LTDA
860799|10.858.049/0001-33|JP DE CARVALHO DERIVADOS DE PETROLEO LTDA|PJ|Combustível|Combustível|248.93|446338|2026-09-19|248.93|2026-09-19|92101|Combustível — JP DE CARVALHO DERIVADOS DE PETROLEO LTDA
876442|10.858.049/0001-33|JP DE CARVALHO DERIVADOS DE PETROLEO LTDA|PJ|Combustível|Combustível|249.77|446605|2026-09-23|249.77|2026-09-23|13363|Combustível — JP DE CARVALHO DERIVADOS DE PETROLEO LTDA
876546|10.858.049/0001-33|JP DE CARVALHO DERIVADOS DE PETROLEO LTDA|PJ|Combustível|Combustível|266.57|150916|2026-09-27|266.57|2026-09-27|188089|Combustível — JP DE CARVALHO DERIVADOS DE PETROLEO LTDA
876319|13.347.016/0001-17|FACEBOOK SERVICOS ONLINE DO BRASIL LTDA.|PJ|Prestador PJ|Impulsionamento|13000.00|92806|2026-09-28|13000.00|2026-09-28|90806|Impulsionamento Meta — 92806
876580|11.948.180/0002-35|AUTO POSTO NM 16 LTDA|PJ|Combustível|Combustível|310.62|2739|2026-09-28|310.62|2026-09-28|801176|Combustível — AUTO POSTO NM 16 LTDA
876329|13.347.016/0001-17|FACEBOOK SERVICOS ONLINE DO BRASIL LTDA.|PJ|Prestador PJ|Impulsionamento|8000.00|92901|2026-09-29|8000.00|2026-09-29|92901|Impulsionamento Meta — 92901
`;

export type AccountantExpense = {
  accountingIdentifier: string;
  cpfCnpj: string;
  name: string;
  partyType: 'PF' | 'PJ';
  role: FinanceContractorRole;
  category: string;
  totalValue: number;
  documentNumber: string;
  contractDate: string;
  paidValue: number;
  paymentDate: string;
  bankDocument: string;
  description: string;
};

export const accountantExpenses: AccountantExpense[] = rawAccountantExpenses
  .trim()
  .split('\n')
  .map((line) => {
    const [
      accountingIdentifier,
      cpfCnpj,
      name,
      partyType,
      role,
      category,
      totalValue,
      documentNumber,
      contractDate,
      paidValue,
      paymentDate,
      bankDocument,
      description,
    ] = line.split('|');
    return {
      accountingIdentifier,
      cpfCnpj,
      name,
      partyType: partyType as 'PF' | 'PJ',
      role: role as FinanceContractorRole,
      category,
      totalValue: Number(totalValue),
      documentNumber,
      contractDate,
      paidValue: Number(paidValue),
      paymentDate,
      bankDocument,
      description,
    };
  });
