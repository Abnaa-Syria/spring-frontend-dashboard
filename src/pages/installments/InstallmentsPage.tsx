import { PhoneOutlined } from '@ant-design/icons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button, Card, Col, Flex, Input, Progress, Row, Segmented, Select, Space, Statistic, Table, Tag, Tooltip, Typography } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../components/PageHeader';
import { api, type Page } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fmtDate, fmtMoney, fmtNumber } from '../../lib/format';
import { InstallmentDrawer } from './InstallmentDrawer';

type Segment = 'due' | 'upcoming' | 'settled';

interface PlanRow {
  id: number;
  deviceId: number;
  total: string;
  downPayment: string;
  installmentCount: number;
  installmentAmount: string;
  count: number;
  paid: number;
  remaining: string;
  dueNow: string;
  overdueCount: number;
  oldestDueAt: string | null;
  next: { seq: number; dueAt: string; amount: string } | null;
  device: {
    id: number; legacyDeviceId: string | null; line: string | null; modelName: string; status: string;
    customer: { id: number; name: string; phone: string; altPhone: string | null; isBlacklisted: boolean };
    address: { city: string; area: string | null; street: string | null } | null;
  };
  lastCollection: { occurredAt: string; amount: string | null; text: string; staffName: string | null } | null;
}

type PlanPage = Page<PlanRow> & { counts: Record<Segment, number> };

const HINT: Record<Segment, string> = {
  due: 'عليهم أقساط ميعادها جه ولسه ما اتدفعتش',
  upcoming: 'منتظمين: الأقساط الجاية لسه ميعادها ماجاش',
  settled: 'خلّصوا كل الأقساط',
};

function lateTag(date: string) {
  const days = dayjs().startOf('day').diff(dayjs(date), 'day');
  const label = days < 60 ? `${days} يوم` : days < 730 ? `${Math.round(days / 30.4)} شهر` : `${Math.floor(days / 365)} سنة`;
  return <Tag color="red">من {label}</Tag>;
}

/** Customers on installments: who owes now, collecting from the office or through a technician. */
export function InstallmentsPage() {
  const { can } = useAuth();
  const [segment, setSegment] = useState<Segment>('due');
  const [line, setLine] = useState<string>();
  const [area, setArea] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);

  const params = { segment, line, area: area || undefined, search: search || undefined, page, pageSize: 25 };
  const { data, isFetching } = useQuery({
    queryKey: ['installments', params],
    queryFn: async () => (await api.get<PlanPage>('/installments', { params })).data,
    placeholderData: keepPreviousData,
  });
  const { data: totals } = useQuery({
    queryKey: ['installments', 'totals'],
    queryFn: async () => (await api.get<{ dueNow: string; remaining: string; collectedThisMonth: string }>('/installments/totals')).data,
  });
  const { data: lines } = useQuery({
    queryKey: ['customer-lines'],
    queryFn: async () => (await api.get<{ line: string; devices: number }[]>('/customers/lines')).data,
    staleTime: 5 * 60_000,
  });
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  return (
    <>
      <PageHeader title="الأقساط" subtitle="مين عليه أقساط متأخرة، وتسجيل التحصيل من المكتب أو مع الفني" />
      <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
        <Col xs={24} md={8}>
          <Card size="small"><Statistic title="المستحق دلوقتي (متأخر)" value={fmtMoney(totals?.dueNow ?? 0)} valueStyle={{ color: 'var(--c-danger)' }} /></Card>
        </Col>
        <Col xs={24} md={8}>
          <Card size="small"><Statistic title="إجمالي المتبقي على العملاء" value={fmtMoney(totals?.remaining ?? 0)} /></Card>
        </Col>
        <Col xs={24} md={8}>
          <Card size="small"><Statistic title="اتحصّل الشهر ده" value={fmtMoney(totals?.collectedThisMonth ?? 0)} valueStyle={{ color: 'var(--c-success, #389e0d)' }} /></Card>
        </Col>
      </Row>

      <Card className="table-card">
        <div className="table-toolbar" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Segmented<Segment>
            value={segment}
            onChange={reset(setSegment)}
            options={[
              { value: 'due', label: `متأخر (${fmtNumber(data?.counts.due ?? 0)})` },
              { value: 'upcoming', label: `منتظم (${fmtNumber(data?.counts.upcoming ?? 0)})` },
              { value: 'settled', label: `خلّص (${fmtNumber(data?.counts.settled ?? 0)})` },
            ]}
          />
          {!!lines?.length && (
            <Select allowClear placeholder="كل الخطوط" style={{ width: 130 }} value={line} onChange={reset(setLine)}
              options={lines.map((l) => ({ value: l.line, label: `خط ${l.line}` }))} />
          )}
          <Input.Search allowClear placeholder="القرية / المنطقة" style={{ width: 180 }} onSearch={(v) => reset(setArea)(v.trim())} />
          <Input.Search allowClear placeholder="اسم، موبايل أو رقم كارت" style={{ width: 220 }} onSearch={(v) => reset(setSearch)(v.trim())} />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{HINT[segment]}</Typography.Text>
        </div>
        <Table<PlanRow>
          rowKey="id"
          loading={isFetching}
          dataSource={data?.items}
          scroll={{ x: 1150 }}
          pagination={{ current: page, pageSize: 25, total: data?.total, onChange: setPage, showSizeChanger: false, showTotal: (t) => `${fmtNumber(t)} عميل` }}
          columns={[
            {
              title: 'العميل',
              width: 220,
              render: (_, r) => (
                <Flex vertical gap={2}>
                  <Link to={`/customers/${r.device.customer.id}`} target="_blank"><Typography.Text strong>{r.device.customer.name}</Typography.Text></Link>
                  <Space size={4} wrap>
                    {r.device.legacyDeviceId && <Tag>كارت {r.device.legacyDeviceId}</Tag>}
                    {r.device.line && <Tag color="blue">{r.device.line}</Tag>}
                    {r.device.customer.isBlacklisted && <Tag color="red">قايمة سودا</Tag>}
                    {r.device.status !== 'ACTIVE' && <Tag>جهاز غير نشط</Tag>}
                  </Space>
                </Flex>
              ),
            },
            {
              title: 'التليفون',
              width: 140,
              render: (_, r) => (
                <Flex vertical>
                  {r.device.customer.phone
                    ? <a href={`tel:${r.device.customer.phone}`} dir="ltr"><PhoneOutlined /> {r.device.customer.phone}</a>
                    : <Typography.Text type="danger">مفيش رقم</Typography.Text>}
                  {r.device.customer.altPhone && <a href={`tel:${r.device.customer.altPhone}`} dir="ltr" style={{ fontSize: 12 }}>{r.device.customer.altPhone}</a>}
                </Flex>
              ),
            },
            {
              title: 'المنطقة',
              width: 130,
              render: (_, r) => (r.device.address ? [r.device.address.area, r.device.address.city].filter((v, i, a) => v && a.indexOf(v) === i).join('، ') : '—'),
            },
            {
              title: 'الخطة',
              width: 170,
              render: (_, r) => (
                <Flex vertical gap={2}>
                  <span>{r.installmentCount} × {fmtMoney(r.installmentAmount)}</span>
                  <Progress percent={Math.round((r.paid / Math.max(r.count, 1)) * 100)} size="small" format={() => `${r.paid}/${r.count}`} style={{ margin: 0 }} />
                </Flex>
              ),
            },
            ...(segment === 'settled' ? [] : [{
              title: segment === 'due' ? 'المتأخر' : 'القسط الجاي',
              width: 170,
              render: (_: unknown, r: PlanRow) => (segment === 'due' ? (
                <Flex vertical gap={2}>
                  <Typography.Text strong type="danger">{fmtMoney(r.dueNow)}</Typography.Text>
                  <Space size={4} wrap>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.overdueCount} قسط</Typography.Text>
                    {r.oldestDueAt && lateTag(r.oldestDueAt)}
                  </Space>
                </Flex>
              ) : r.next ? <Flex vertical><span>{fmtMoney(r.next.amount)}</span><Typography.Text type="secondary" style={{ fontSize: 12 }}>{fmtDate(r.next.dueAt)}</Typography.Text></Flex> : '—'),
            }, {
              title: 'المتبقي',
              width: 110,
              render: (_: unknown, r: PlanRow) => fmtMoney(r.remaining),
            }]),
            {
              title: 'آخر تحصيل',
              width: 200,
              render: (_, r) => (r.lastCollection ? (
                <Tooltip title={r.lastCollection.text}>
                  <Flex vertical>
                    <span>{r.lastCollection.amount ? fmtMoney(r.lastCollection.amount) : '—'}</span>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {fmtDate(r.lastCollection.occurredAt)}{r.lastCollection.staffName && ` · ${r.lastCollection.staffName}`}
                    </Typography.Text>
                  </Flex>
                </Tooltip>
              ) : <Typography.Text type="secondary">مفيش</Typography.Text>),
            },
            {
              title: '',
              width: 110,
              fixed: 'right',
              render: (_, r) => (
                <Button size="small" type={segment === 'due' && can('payment.verify') ? 'primary' : 'default'} onClick={() => setOpen(r.deviceId)}>
                  {segment !== 'settled' && can('payment.verify') ? 'تحصيل' : 'التفاصيل'}
                </Button>
              ),
            },
          ]}
        />
      </Card>
      <InstallmentDrawer deviceId={open} onClose={() => setOpen(null)} />
    </>
  );
}
