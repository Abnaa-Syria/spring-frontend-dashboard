import { CreditCardOutlined, HistoryOutlined } from '@ant-design/icons';
import { Button, Card, Col, Descriptions, Empty, Flex, Progress, Row, Space, Table, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useAuth } from '../../lib/auth';
import { fmtAddress, fmtDate, fmtMoney, fmtNumber } from '../../lib/format';
import { DEVICE_PAYMENT, STAGE_NAME } from '../../lib/labels';
import { InstallmentDrawer } from '../installments/InstallmentDrawer';
import { PlanFormModal } from '../installments/PlanFormModal';
import type { Address, CustomerDevice } from './types';

function dueTag(date: string | null) {
  if (!date) return <Typography.Text type="secondary">—</Typography.Text>;
  const days = dayjs(date).startOf('day').diff(dayjs().startOf('day'), 'day');
  const color = days < 0 ? 'red' : days <= 7 ? 'orange' : 'default';
  const hint = days < 0 ? overdueText(-days) : days === 0 ? 'اليوم' : `بعد ${days} يوم`;
  return <Space size={4} wrap>{fmtDate(date)}<Tag color={color}>{hint}</Tag></Space>;
}

function overdueText(days: number) {
  if (days < 60) return `متأخرة ${days} يوم`;
  const months = Math.round(days / 30.4);
  return months < 24 ? `متأخرة ${months} شهر` : `متأخرة ${Math.floor(months / 12)} سنة`;
}

/** One device as the office knows it: the card header, its stages, salt readings and installments. */
export function DeviceCard({ device: d, customerId, address, onShowHistory }: {
  device: CustomerDevice;
  customerId: number;
  address?: Address;
  onShowHistory: () => void;
}) {
  const { can } = useAuth();
  const [drawer, setDrawer] = useState(false);
  const [planForm, setPlanForm] = useState(false);
  const plan = d.installmentPlan;
  const paid = plan?.installments.filter((i) => Number(i.paidAmount) >= Number(i.amount)).length ?? 0;
  const remaining = plan?.installments.reduce((t, i) => t + Number(i.amount) - Number(i.paidAmount), 0) ?? 0;
  const nextInstallment = plan?.installments.find((i) => Number(i.paidAmount) < Number(i.amount));
  const lastTds = d.maintenance[0];

  return (
    <Card
      size="small"
      style={{ marginBottom: 16 }}
      title={
        <Flex gap={8} wrap align="center">
          <Typography.Text strong style={{ fontSize: 15 }}>
            {d.legacyDeviceId ? `كارت ${d.legacyDeviceId}` : d.product?.nameAr ?? d.modelName}
          </Typography.Text>
          {d.legacyDeviceId && <Typography.Text type="secondary">{d.product?.nameAr ?? d.modelName}</Typography.Text>}
          {d.line && <Tag color="blue">خط {d.line}</Tag>}
          {d.paymentType && <Tag color={DEVICE_PAYMENT[d.paymentType].color}>{DEVICE_PAYMENT[d.paymentType].label}</Tag>}
          {d.isExternal && <Tag color="purple">جهاز خارجي</Tag>}
          {d.status !== 'ACTIVE' && <Tag>{d.status === 'REPLACED' ? 'مستبدل' : 'غير نشط'}</Tag>}
        </Flex>
      }
      extra={(
        <Space size={6}>
          {plan
            ? <Button size="small" icon={<CreditCardOutlined />} onClick={() => setDrawer(true)}>الأقساط</Button>
            : can('customer.write') && <Button size="small" icon={<CreditCardOutlined />} onClick={() => setPlanForm(true)}>خطة أقساط</Button>}
          <Button size="small" icon={<HistoryOutlined />} onClick={onShowHistory}>السجل ({fmtNumber(d._count.activities)})</Button>
        </Space>
      )}
    >
      <Descriptions
        size="small"
        column={{ xs: 1, sm: 2, lg: 4 }}
        items={[
          { label: 'رقم العقد', children: d.contractNumber ?? '—' },
          { label: 'التعاقد', children: fmtDate(d.contractedAt) },
          { label: 'التركيب', children: fmtDate(d.installedAt) },
          { label: 'ثمن الجهاز', children: d.price ? fmtMoney(d.price) : '—' },
          { label: 'نظام الدفع', children: d.paymentTerms ? <bdi dir="ltr">{d.paymentTerms}</bdi> : '—' },
          { label: 'المندوب', children: d.salesRep ?? '—' },
          { label: 'العرض', children: d.offer ?? '—' },
          { label: 'الكود القديم', children: d.legacyCode ?? '—' },
          ...(d.freeChangesUntil ? [{ label: 'تغيير مجاني حتى', children: dueTag(d.freeChangesUntil) }] : []),
          { label: 'مكان التركيب', span: 2, children: address ? [fmtAddress(address), address.details].filter(Boolean).join(' — ') : '—' },
          ...(d.serialNumber ? [{ label: 'الرقم التسلسلي', children: <bdi dir="ltr">{d.serialNumber}</bdi> }] : []),
          ...(d.notes ? [{ label: 'ملاحظات', span: 'filled' as const, children: <span style={{ whiteSpace: 'pre-line' }}>{d.notes}</span> }] : []),
        ]}
      />

      <Row gutter={[16, 16]} style={{ marginTop: 12 }}>
        <Col xs={24} xl={14}>
          <Typography.Text strong>المراحل</Typography.Text>
          <Table
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={d.cartridges}
            style={{ marginTop: 6 }}
            locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="لا توجد مراحل مسجلة" /> }}
            columns={[
              { title: 'المرحلة', render: (_, k) => STAGE_NAME[k.stage] ?? k.product?.nameAr ?? `المرحلة ${k.stage}` },
              { title: 'آخر تغيير', dataIndex: 'installedAt', render: fmtDate },
              {
                title: 'الميعاد القادم',
                render: (_, k) => (k.stage === 4 && !k.nextDueAt
                  ? <Typography.Text type="secondary">حسب قراءة الأملاح</Typography.Text>
                  : dueTag(k.nextDueAt)),
              },
            ]}
          />
        </Col>
        <Col xs={24} xl={10}>
          <Typography.Text strong>قراءات الأملاح (TDS)</Typography.Text>
          {d.maintenance.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="لا توجد قراءات" />
          ) : (
            <>
              <Flex gap={16} style={{ margin: '6px 0' }}>
                <span>آخر قراءة ({fmtDate(lastTds.performedAt)}):</span>
                <span>داخل <b>{lastTds.tdsIn ?? '—'}</b></span>
                <span>خارج <b>{lastTds.tdsOut ?? '—'}</b></span>
              </Flex>
              <Table
                size="small"
                rowKey="id"
                pagination={false}
                dataSource={d.maintenance}
                scroll={{ y: 200 }}
                columns={[
                  { title: 'التاريخ', dataIndex: 'performedAt', render: fmtDate },
                  { title: 'داخل', dataIndex: 'tdsIn', render: (v) => v ?? '—' },
                  { title: 'خارج', dataIndex: 'tdsOut', render: (v) => v ?? '—' },
                ]}
              />
            </>
          )}
        </Col>
      </Row>

      {plan && (
        <div style={{ marginTop: 16 }}>
          <Typography.Text strong>الأقساط</Typography.Text>
          <Flex gap={24} wrap align="center" style={{ marginTop: 6 }}>
            <span>الإجمالي <b>{fmtMoney(plan.total)}</b></span>
            <span>المقدم <b>{fmtMoney(plan.downPayment)}</b></span>
            <span><b>{plan.installmentCount}</b> قسط × <b>{fmtMoney(plan.installmentAmount)}</b></span>
            <span>المتبقي <b style={{ color: remaining > 0 ? 'var(--c-danger)' : undefined }}>{fmtMoney(remaining)}</b></span>
            {nextInstallment && <span>القسط القادم {dueTag(nextInstallment.dueAt)}</span>}
            <Progress percent={Math.round((paid / Math.max(plan.installments.length, 1)) * 100)} size="small" style={{ width: 180, margin: 0 }}
              format={() => `${paid}/${plan.installments.length}`} />
          </Flex>
          {plan.installments.some((i) => i.note) && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {[...new Set(plan.installments.map((i) => i.note).filter(Boolean))].join(' · ')}
            </Typography.Text>
          )}
        </div>
      )}
      <InstallmentDrawer deviceId={drawer ? d.id : null} onClose={() => setDrawer(false)} />
      <PlanFormModal device={planForm ? d : null} customerId={customerId} onClose={() => setPlanForm(false)} />
    </Card>
  );
}
