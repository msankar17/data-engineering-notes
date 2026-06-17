import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';
import HomepageFeatures from '@site/src/components/HomepageFeatures';
import styles from './index.module.css';

const stats = [
  {number: '20+', label: 'Years in program & data engineering leadership'},
  {number: '125+', label: 'Onshore & offshore engineers led across programs'},
  {number: '2', label: 'AWS certifications — Solutions Architect & Data Analytics Specialty'},
];

function HomepageHeader() {
  return (
    <header className={styles.heroBanner}>
      <div className="container">
        <div className={styles.heroInner}>
          <div className={styles.heroText}>
            <span className={styles.badge}>● Data Engineering &amp; Cloud</span>
            <Heading as="h1" className={styles.heroTitle}>
              Sankar Sundaram
            </Heading>
            <p className={styles.heroSubtitle}>
              Data Engineering Leader &middot; AWS Cloud Consultant &middot;
              Program Manager. 20+ years turning strategic data pipeline,
              data quality, and analytics programs into shipped, reliable
              platforms.
            </p>
            <div className={styles.buttons}>
              <Link
                className={clsx('button button--lg', styles.primaryButton)}
                to="/docs/foundations/pipeline-overview">
                Explore the Data Engineering Notes
              </Link>
              <Link
                className={clsx(
                  'button button--outline button--lg',
                  styles.secondaryButton,
                )}
                to="https://www.linkedin.com/in/sankar-sundaram-2028103b/">
                Connect on LinkedIn
              </Link>
            </div>
          </div>
          <div className={styles.avatarWrap}>
            <img
              className={styles.avatar}
              src={useBaseUrl('/img/avatar.jpg')}
              alt="Sankar Sundaram"
            />
          </div>
        </div>
        <div className={styles.statsStrip}>
          {stats.map((s) => (
            <div key={s.label}>
              <div className={styles.statNumber}>{s.number}</div>
              <div className={styles.statLabel}>{s.label}</div>
            </div>
          ))}
        </div>
      </div>
    </header>
  );
}

export default function Home() {
  return (
    <Layout
      title="About"
      description="Sankar Sundaram — Data Engineering leader and AWS cloud consultant. 20+ years leading strategic data pipeline, data quality, and analytics programs.">
      <HomepageHeader />
      <main>
        <section className={clsx('container margin-vert--lg', styles.aboutSection)}>
          <div className="row">
            <div className="col col--8 col--offset-2">
              <Heading as="h2">About me</Heading>
              <p>
                I'm a Program Manager with over 20 years of experience leading
                strategic data programs, with a focus on data pipelines, data
                quality, and analytics. I've grown and run data engineering
                initiatives end to end &mdash; from architecture and vendor
                selection through delivery &mdash; while leading global teams
                that average 25+ associates onshore and 100+ offshore.
              </p>
              <p>
                I'm an avid learner. Alongside my program management work,
                I've kept my technical skills current in analytics and AWS
                cloud, earning the{' '}
                <strong>AWS Certified Solutions Architect</strong> and{' '}
                <strong>AWS Certified Data Analytics &ndash; Specialty</strong>{' '}
                certifications. I like getting into the technical and domain
                details when it matters, and I pride myself on building
                solutions to real customer problems while motivating and
                growing the people on my team.
              </p>
              <p>
                This site is where I organize what I've learned &mdash; a
                running knowledge base on data ingestion, processing, storage,
                governance, and the cloud platforms (AWS, Databricks,
                Snowflake, Azure) that data engineering teams build on. Use
                the <strong>Data Engineering Notes</strong> link above to
                browse it.
              </p>
            </div>
          </div>
        </section>
        <HomepageFeatures />
      </main>
    </Layout>
  );
}
