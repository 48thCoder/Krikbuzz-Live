import 'dotenv/config'
import express from 'express'
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

const app = express()
const server = createServer(app)
const hub = new WebSocketServer({ server, path: '/ws' })
app.use(express.json({ limit: '16kb' }))
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))
app.use(express.static('client/dist'))
server.listen(Number(process.env.PORT || 3000), '0.0.0.0')
