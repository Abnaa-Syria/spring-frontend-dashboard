import { DownloadOutlined, PlusOutlined } from '@ant-design/icons';
import { PageHeader } from '../../components/PageHeader';
import { downloadCsv, fetchAll } from '../../lib/export';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { App, Button, Card, Input, Select, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, errorMessage, type Page } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fmtDate } from '../../lib/format';
import { customerSince, type CustomerRow } from './types';

export function CustomersPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [line, setLine] = useState<string>();
  const [flag, setFlag] = useState<string>();
  const [page, setPage] = useState(1);
  const filters = { search: search || undefined, line, flag };

  const { data, isFetching } = useQuery({
    queryKey: ['customers', filters, page],
    queryFn: async () => (await api.get<Page<CustomerRow>>('/customers', { params: { ...filters, page } })).data,
    placeholderData: keepPreviousData,
  });
  const { data: lines } = useQuery({
    queryKey: ['customer-lines'],
    queryFn: async () => (await api.get<{ line: string; devices: number }[]>('/customers/lines')).data,
    staleTime: 5 * 60_000,
  });

  const { message } = App.useApp();
  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows = await fetchAll<CustomerRow>('/customers', filters);
      downloadCsv('customers', [
        { title: 'الاسم', value: (c) => c.name },
        { title: 'الكروت', value: (c) => c.devices.map((d) => d.legacyDeviceId).filter(Boolean).join(' - ') },
        { title: 'الخط', value: (c) => [...new Set(c.devices.map((d) => d.line).filter(Boolean))].join(' - ') },
        { title: 'الموبايل', value: (c) => c.phone },
        { title: 'موبايل آخر', value: (c) => c.altPhone },
        { title: 'المحافظة', value: (c) => c.addresses[0]?.governorate },
        { title: 'المدينة', value: (c) => c.addresses[0]?.city },
        { title: 'المنطقة', value: (c) => c.addresses[0]?.area },
        { title: 'الأجهزة', value: (c) => c._count.devices },
        { title: 'طلبات الخدمة', value: (c) => c._count.serviceRequests },
        { title: 'طلبات المتجر', value: (c) => c._count.orders },
        { title: 'حساب التطبيق', value: (c) => (c.userId ? 'نعم' : 'لا') },
        { title: 'بلاك ليست', value: (c) => (c.isBlacklisted ? 'نعم' : '') },
        { title: 'عميل منذ', value: (c) => fmtDate(customerSince(c)) },
      ], rows);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
    <PageHeader
      title="العملاء"
      subtitle={data ? `${data.total.toLocaleString('en-US')} عميل` : undefined}
      actions={<>
        <Button icon={<DownloadOutlined />} loading={exporting} onClick={exportCsv}>تصدير Excel</Button>
        {can('customer.write') && <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/customers/new')}>عميل جديد</Button>}
      </>}
    />
    <Card className="table-card">
      <div className="table-toolbar" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Input.Search
          placeholder="الاسم، الموبايل، رقم الكارت أو رقم العقد"
          allowClear
          onSearch={(v) => { setSearch(v.trim()); setPage(1); }}
          style={{ maxWidth: 360 }}
        />
        {!!lines?.length && (
          <Select
            allowClear
            placeholder="كل الخطوط"
            style={{ minWidth: 140 }}
            value={line}
            onChange={(v) => { setLine(v); setPage(1); }}
            options={lines.map((l) => ({ value: l.line, label: `خط ${l.line} (${l.devices.toLocaleString('en-US')})` }))}
          />
        )}
        <Select
          allowClear
          placeholder="كل العملاء"
          style={{ minWidth: 160 }}
          value={flag}
          onChange={(v) => { setFlag(v); setPage(1); }}
          options={[
            { value: 'installments', label: 'عملاء بالقسط' },
            { value: 'external', label: 'أجهزة خارجية' },
            { value: 'blacklisted', label: 'بلاك ليست' },
            { value: 'app', label: 'مسجلين في التطبيق' },
          ]}
        />
      </div>
      <Table<CustomerRow>
        rowKey="id"
        loading={isFetching}
        dataSource={data?.items}
        scroll={{ x: 800 }}
        rowClassName="clickable"
        onRow={(c) => ({ onClick: () => navigate(`/customers/${c.id}`) })}
        pagination={{ current: page, pageSize: 20, total: data?.total, onChange: setPage, showSizeChanger: false }}
        columns={[
          {
            title: 'الاسم',
            render: (_, c) => (
              <>
                <Typography.Text strong>{c.name}</Typography.Text>
                {c.isBlacklisted && <Tag color="magenta" style={{ marginInlineStart: 6 }}>بلاك ليست</Tag>}
              </>
            ),
          },
          {
            title: 'الكارت',
            render: (_, c) => {
              const cards = c.devices.map((d) => d.legacyDeviceId).filter(Boolean);
              return cards.length ? cards.join('، ') : '—';
            },
          },
          { title: 'الموبايل', dataIndex: 'phone', render: (v: string) => (v ? <span dir="ltr">{v}</span> : '—') },
          {
            title: 'المنطقة',
            render: (_, c) => (c.addresses[0] ? [c.addresses[0].area, c.addresses[0].city].filter(Boolean).join('، ') : '—'),
          },
          { title: 'الخط', render: (_, c) => [...new Set(c.devices.map((d) => d.line).filter(Boolean))].join('، ') || '—' },
          { title: 'الأجهزة', render: (_, c) => c._count.devices },
          { title: 'طلبات الخدمة', render: (_, c) => c._count.serviceRequests },
          {
            title: 'الحساب',
            render: (_, c) => (c.userId ? <Tag color="green">مسجل بالتطبيق</Tag> : <Tag>بدون حساب</Tag>),
          },
          { title: 'عميل منذ', render: (_, c) => fmtDate(customerSince(c)) },
        ]}
      />
    </Card>
    </>
  );
}
