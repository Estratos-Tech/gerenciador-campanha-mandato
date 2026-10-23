'use client';

import { useId } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const dfNeighborhoods = [
  'Águas Claras', 'Areal', 'Arniqueira', 'Arapoanga',
  'Asa Norte', 'Asa Sul', 'Noroeste', 'Vila Planalto', 'Vila Telebrasília',
  'Brazlândia Centro', 'Setor Norte - Brazlândia', 'Setor Sul - Brazlândia', 'Veredas - Brazlândia',
  'Candangolândia',
  'Ceilândia Centro', 'Ceilândia Norte', 'Ceilândia Sul', 'Guariroba', 'P Norte', 'P Sul',
  'QNN - Ceilândia Norte', 'QNM - Ceilândia Sul', 'QNP - Ceilândia Sul', 'Setor O', 'Sol Nascente', 'Pôr do Sol',
  'Cruzeiro Novo', 'Cruzeiro Velho', 'Sudoeste', 'Octogonal',
  'Fercal', 'Engenho Velho - Fercal', 'Queima Lençol - Fercal',
  'Gama Centro', 'Gama Leste', 'Gama Norte', 'Gama Oeste', 'Gama Setor Sul',
  'Guará I', 'Guará II', 'Lúcio Costa', 'Setor de Oficinas Sul - Guará',
  'Itapoã', 'Itapoã Parque',
  'Jardim Botânico', 'Jardins Mangueiral', 'São Gabriel', 'Tororó',
  'Lago Norte', 'Taquari', 'Varjão',
  'Lago Sul', 'Setor de Habitações Individuais Sul',
  'Núcleo Bandeirante', 'Metropolitana', 'Vargem Bonita',
  'Paranoá', 'Paranoá Parque',
  'Park Way', 'Vargem Bonita - Park Way',
  'Planaltina Centro', 'Arapoanga - Planaltina', 'Estância', 'Jardim Roriz', 'Mestre D’Armas', 'Vale do Amanhecer', 'Vila Buritis',
  'Recanto das Emas', 'Recanto das Emas I', 'Recanto das Emas II', 'Vargem da Benção',
  'Riacho Fundo I', 'Riacho Fundo II',
  'Samambaia Centro', 'Samambaia Norte', 'Samambaia Sul', 'Expansão de Samambaia',
  'Santa Maria Norte', 'Santa Maria Sul', 'Santos Dumont - Santa Maria', 'Porto Rico - Santa Maria',
  'São Sebastião Centro', 'Jardim ABC', 'Morro Azul', 'Residencial Oeste', 'Vila do Boa',
  'SCIA', 'Estrutural', 'Cidade do Automóvel',
  'SIA',
  'Sobradinho I', 'Sobradinho II', 'Grande Colorado', 'Setor de Mansões de Sobradinho',
  'Taguatinga Centro', 'Taguatinga Norte', 'Taguatinga Sul', 'M Norte', 'QNA', 'QNB', 'QNC', 'QND',
  'QNE', 'QNF', 'QNG', 'QNH', 'QNI', 'QNJ', 'QNL', 'QNM', 'QSA', 'QSB', 'QSC', 'QSD', 'QSE', 'QSF',
  'Vicente Pires', 'Colônia Agrícola Samambaia', 'Colônia Agrícola Vicente Pires', '26 de Setembro',
];

export function DfNeighborhoodField({ required = true, defaultValue = '' }: { required?: boolean; defaultValue?: string }) {
  const listId = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={`neighborhood-${listId}`}>Bairro onde mora</Label>
      <Input
        id={`neighborhood-${listId}`}
        name="neighborhood"
        defaultValue={defaultValue}
        list={listId}
        required={required}
        autoComplete="address-level3"
        placeholder="Comece a digitar: Samambaia Sul…"
      />
      <datalist id={listId}>
        {dfNeighborhoods.map((neighborhood) => (
          <option key={neighborhood} value={neighborhood} />
        ))}
      </datalist>
      <p className="text-xs text-muted-foreground">
        Escolha uma sugestão ou escreva o bairro completo.
      </p>
    </div>
  );
}
