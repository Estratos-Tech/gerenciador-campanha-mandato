'use client';
import {useAmendmentNotifications} from './use-amendment-notifications';
import {notificationCounts} from '@/lib/amendment-notifications-store';
import {Bell} from 'lucide-react';
import {Button} from '@/components/ui/button';
export function AmendmentNotificationButton({tenantId,userId='preview',onOpen}:{tenantId:string;userId?:string;onOpen:()=>void}){
 const {data,error,loading}=useAmendmentNotifications(tenantId,userId);
 const counts=data?notificationCounts(data):null,count=counts?.total||0;
 const failed=!!error;
 const label=failed?'Alertas de emendas: não foi possível atualizar':loading?'Carregando alertas de emendas':`Alertas de emendas: ${count} não lidos ${counts?.global?'no escopo do tenant':'no retrato disponível'}${data?.settings?.enabled?'':' · monitoramento desativado'}`;
 return <Button className="ml-2 gap-2" variant="outline" size="sm" title={label} aria-label={label} onClick={onOpen}><Bell className="size-4"/><span>{failed?'!':count||'Alertas'}</span></Button>;
}
