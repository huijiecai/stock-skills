import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Form, Input, Tabs, message } from 'antd'
import { useNavigate } from 'react-router'
import { authApi } from '../../api/endpoints'

export function LoginPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()

  const login = useMutation({
    mutationFn: (v: { email: string; password: string }) => authApi.login(v.email, v.password),
    onSuccess: async () => { await qc.invalidateQueries(); navigate('/ai', { replace: true }) },
    onError: (e: Error) => message.error(e.message),
  })
  const register = useMutation({
    mutationFn: (v: { email: string; password: string; displayName: string }) =>
      authApi.register(v.email, v.password, v.displayName),
    onSuccess: async () => { await qc.invalidateQueries(); navigate('/ai', { replace: true }) },
    onError: (e: Error) => message.error(e.message),
  })

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', background: 'var(--p-bg)' }}>
      <div className="p-card" style={{ width: 390, padding: '28px 28px 20px' }}>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: 1 }}>验法</div>
          <div style={{ color: 'var(--p-soft)', fontSize: 12.5, marginTop: 4 }}>
            AI 交易系统经营平台
          </div>
        </div>
        <Tabs
          items={[
            {
              key: 'login', label: '登录',
              children: (
                <Form layout="vertical" onFinish={(v) => login.mutate(v)}>
                  <Form.Item name="email" label="邮箱" rules={[{ required: true }]}>
                    <Input placeholder="you@example.com" />
                  </Form.Item>
                  <Form.Item name="password" label="密码" rules={[{ required: true }]}>
                    <Input.Password />
                  </Form.Item>
                  <Button type="primary" htmlType="submit" block loading={login.isPending}>
                    登 录
                  </Button>
                </Form>
              ),
            },
            {
              key: 'register', label: '注册',
              children: (
                <Form layout="vertical" onFinish={(v) => register.mutate(v)}>
                  <Form.Item name="email" label="邮箱" rules={[{ required: true, type: 'email' }]}>
                    <Input placeholder="you@example.com" />
                  </Form.Item>
                  <Form.Item name="displayName" label="昵称">
                    <Input />
                  </Form.Item>
                  <Form.Item name="password" label="密码（至少 8 位）"
                    rules={[{ required: true, min: 8 }]}>
                    <Input.Password />
                  </Form.Item>
                  <Button type="primary" htmlType="submit" block loading={register.isPending}>
                    注 册
                  </Button>
                </Form>
              ),
            },
          ]}
        />
      </div>
    </div>
  )
}
